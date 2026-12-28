//! Windows desktop duplication. All D3D objects stay on the capture thread.
use std::time::{Duration, Instant};
use windows::{
    core::{s, Interface, Result, PCSTR},
    Win32::{
        Foundation::HMODULE,
        Graphics::{
            Direct3D::{Fxc::D3DCompile, D3D_DRIVER_TYPE_UNKNOWN, D3D_FEATURE_LEVEL_11_0},
            Direct3D11::*,
            Dxgi::{Common::*, *},
        },
    },
};
use xcap::image::RgbaImage;

// Use the same four sample locations as the CPU path. The BGRA input view
// supplies logical RGB channels and the output texture stores RGBA bytes.
const SCALE: &str = r#"
Texture2D<float4> desktop : register(t0);
RWTexture2D<unorm float4> outputPixels : register(u0);
[numthreads(8,8,1)]
void main(uint3 id : SV_DispatchThreadID) {
    uint2 src, dst;
    desktop.GetDimensions(src.x, src.y);
    outputPixels.GetDimensions(dst.x, dst.y);
    if (any(id.xy >= dst)) return;
    uint2 a = (4 * id.xy + 1) * src / (4 * dst);
    uint2 b = (4 * id.xy + 3) * src / (4 * dst);
    float3 rgb = desktop[a].rgb + desktop[b].rgb + desktop[uint2(a.x,b.y)].rgb + desktop[uint2(b.x,a.y)].rgb;
    outputPixels[id.xy] = float4(rgb * 0.25, 1);
}
"#;

#[derive(Default)]
pub struct Capture {
    session: Option<Session>,
    retry: Option<Instant>,
}

pub enum Frame {
    Ready(RgbaImage),
    Unchanged,
    Fallback,
}

impl Capture {
    pub fn next(&mut self, bounds: [i32; 4], limit: u32) -> Frame {
        if self.retry.is_some_and(|time| Instant::now() < time) {
            return Frame::Fallback;
        }
        if self.session.as_ref().is_some_and(|s| s.bounds != bounds) {
            self.session = None;
        }
        if self.session.is_none() {
            self.session = unsafe { Session::open(bounds, limit) }.ok();
        }
        if let Some(session) = &self.session {
            match unsafe { session.read() } {
                Ok(Some(image)) => return Frame::Ready(image),
                Ok(None) => return Frame::Unchanged,
                Err(_) => self.session = None,
            }
        }
        // Display change, lock screen, rotated output or unsupported driver.
        self.retry = Some(Instant::now() + Duration::from_secs(10));
        Frame::Fallback
    }
}

struct Session {
    bounds: [i32; 4],
    duplication: IDXGIOutputDuplication,
    context: ID3D11DeviceContext,
    input: ID3D11Texture2D,
    output: ID3D11Texture2D,
    staging: ID3D11Texture2D,
    width: u32,
    height: u32,
}

unsafe fn find_output(bounds: [i32; 4]) -> Result<(IDXGIAdapter1, IDXGIOutput1)> {
    let factory: IDXGIFactory1 = CreateDXGIFactory1()?;
    for i in 0.. {
        let adapter = factory.EnumAdapters1(i)?;
        for j in 0.. {
            let Ok(output) = adapter.EnumOutputs(j) else {
                break;
            };
            let desc = output.GetDesc()?;
            let r = desc.DesktopCoordinates;
            if desc.AttachedToDesktop.as_bool()
                && desc.Rotation == DXGI_MODE_ROTATION_IDENTITY
                && [r.left, r.top, r.right - r.left, r.bottom - r.top] == bounds
            {
                return Ok((adapter, output.cast()?));
            }
        }
    }
    unreachable!()
}

impl Session {
    unsafe fn open(bounds: [i32; 4], limit: u32) -> Result<Self> {
        let (adapter, monitor) = find_output(bounds)?;
        let (mut device, mut context) = (None, None);
        D3D11CreateDevice(
            &adapter,
            D3D_DRIVER_TYPE_UNKNOWN,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            Some(&[D3D_FEATURE_LEVEL_11_0]),
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut context),
        )?;
        let (device, context) = (device.unwrap(), context.unwrap());
        let duplication = monitor.DuplicateOutput(&device)?;
        let (w, h) = (bounds[2] as u32, bounds[3] as u32);
        let scale = (limit as f32 / w.max(h) as f32).min(1.0);
        let width = ((w as f32 * scale).round() as u32).max(1);
        let height = ((h as f32 * scale).round() as u32).max(1);
        let texture = |desc: D3D11_TEXTURE2D_DESC| -> Result<ID3D11Texture2D> {
            let mut tex = None;
            device.CreateTexture2D(&desc, None, Some(&mut tex))?;
            Ok(tex.unwrap())
        };
        let desc = D3D11_TEXTURE2D_DESC {
            Width: width,
            Height: height,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_R8G8B8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            ..Default::default()
        };
        let input = texture(D3D11_TEXTURE2D_DESC {
            Width: w,
            Height: h,
            Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            BindFlags: D3D11_BIND_SHADER_RESOURCE.0 as u32,
            ..desc
        })?;
        let output = texture(D3D11_TEXTURE2D_DESC {
            BindFlags: D3D11_BIND_UNORDERED_ACCESS.0 as u32,
            ..desc
        })?;
        let staging = texture(D3D11_TEXTURE2D_DESC {
            Usage: D3D11_USAGE_STAGING,
            CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
            ..desc
        })?;
        let (mut srv, mut uav, mut code, mut shader) = (None, None, None, None);
        device.CreateShaderResourceView(&input, None, Some(&mut srv))?;
        device.CreateUnorderedAccessView(&output, None, Some(&mut uav))?;
        D3DCompile(
            SCALE.as_ptr().cast(),
            SCALE.len(),
            PCSTR::null(),
            None,
            None,
            s!("main"),
            s!("cs_5_0"),
            0,
            0,
            &mut code,
            None,
        )?;
        let code = code.unwrap();
        let bytes =
            std::slice::from_raw_parts(code.GetBufferPointer().cast(), code.GetBufferSize());
        device.CreateComputeShader(bytes, None, Some(&mut shader))?;
        context.CSSetShader(shader.as_ref(), None);
        context.CSSetShaderResources(0, Some(&[srv]));
        context.CSSetUnorderedAccessViews(0, 1, Some(&uav), None);
        Ok(Self {
            bounds,
            duplication,
            context,
            input,
            output,
            staging,
            width,
            height,
        })
    }

    unsafe fn read(&self) -> Result<Option<RgbaImage>> {
        let mut info = DXGI_OUTDUPL_FRAME_INFO::default();
        let mut resource = None;
        if let Err(error) = self
            .duplication
            .AcquireNextFrame(0, &mut info, &mut resource)
        {
            if error.code() == DXGI_ERROR_WAIT_TIMEOUT {
                return Ok(None);
            }
            return Err(error);
        }
        // Pair every successful Acquire with Release, including cast failures.
        let source = resource.unwrap().cast::<ID3D11Texture2D>();
        if let Ok(texture) = &source {
            self.context.CopyResource(&self.input, texture);
        }
        self.duplication.ReleaseFrame()?;
        source?;
        self.scale().map(Some)
    }

    unsafe fn scale(&self) -> Result<RgbaImage> {
        self.context
            .Dispatch(self.width.div_ceil(8), self.height.div_ceil(8), 1);
        self.context.CopyResource(&self.staging, &self.output);
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        self.context
            .Map(&self.staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;
        // The staging texture is RGBA8. RowPitch includes driver padding.
        let row = self.width as usize * 4;
        let mut bytes = Vec::with_capacity(row * self.height as usize);
        for y in 0..self.height as usize {
            let ptr = mapped.pData.cast::<u8>().add(y * mapped.RowPitch as usize);
            bytes.extend_from_slice(std::slice::from_raw_parts(ptr, row));
        }
        self.context.Unmap(&self.staging, 0);
        Ok(RgbaImage::from_raw(self.width, self.height, bytes).unwrap())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires a Windows desktop and Direct3D 11"]
    fn desktop_and_scale() {
        // Release CI includes ignored tests, but hosted runners may lack a GPU.
        if std::env::var_os("GITHUB_ACTIONS").is_some() {
            return;
        }
        let m = xcap::Monitor::from_point(0, 0).unwrap();
        let w = m.width().unwrap();
        let h = m.height().unwrap();
        let bounds = [m.x().unwrap(), m.y().unwrap(), w as i32, h as i32];
        unsafe {
            let session = Session::open(bounds, 1280).unwrap();
            let pixels: Vec<u32> = (0..w * h)
                .map(|i| {
                    if i / w < h / 2 {
                        0xffe03010
                    } else {
                        0xff1020f0
                    }
                })
                .collect();
            session.context.UpdateSubresource(
                &session.input,
                0,
                None,
                pixels.as_ptr().cast(),
                w * 4,
                0,
            );
            let scaled = session.scale().unwrap();
            assert_eq!(scaled.width().max(scaled.height()), w.max(h).min(1280));
            assert_eq!(scaled.get_pixel(0, 0).0, [224, 48, 16, 255]);
            assert_eq!(
                scaled.get_pixel(0, scaled.height() - 1).0,
                [16, 32, 240, 255]
            );
            let mut times = vec![];
            for _ in 0..90 {
                let start = Instant::now();
                if let Some(frame) = session.read().unwrap() {
                    times.push(start.elapsed());
                    assert_eq!(frame.dimensions(), scaled.dimensions());
                }
                std::thread::sleep(Duration::from_millis(33).saturating_sub(start.elapsed()));
            }
            assert!(!times.is_empty());
            times.sort();
            eprintln!(
                "GPU {w}x{h} -> {:?}, {} new frames, median {:?}, p95 {:?}",
                scaled.dimensions(),
                times.len(),
                times[times.len() / 2],
                times[times.len() * 95 / 100]
            );
        }
    }
}
