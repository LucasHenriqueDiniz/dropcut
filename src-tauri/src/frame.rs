//! Works out the exact pixels of the exported picture.
//!
//! Every size here is the *short side* of the frame, so "720p" means 1280x720
//! for a landscape clip and 720x1280 for a phone clip.

/// Shape of the exported picture: its aspect and how large it may get before
/// the encoder would be inventing pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FrameShape {
    source: (u32, u32),
    /// Width over height of the exported frame.
    aspect: f64,
    /// Largest useful short side. Above this the source would be upscaled.
    pub max_short_side: u32,
}

/// The exported frame and the picture inside it. They only differ when the
/// chosen aspect is not the one of the source, and the rest becomes black bars.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FrameSize {
    pub frame: (u32, u32),
    pub picture: (u32, u32),
}

/// H.264 with 4:2:0 chroma needs both sides to be even.
fn even(value: f64) -> u32 {
    ((value / 2.0).round() as u32).max(1) * 2
}

impl FrameShape {
    pub fn new(format: &str, source_width: u32, source_height: u32) -> Self {
        let width = source_width.max(2) as f64;
        let height = source_height.max(2) as f64;
        let aspect = match format {
            "landscape" => 16.0 / 9.0,
            "vertical" => 9.0 / 16.0,
            _ => width / height,
        };

        // The frame may grow until the picture inside it reaches its original
        // size, which happens on whichever side touches the frame first.
        let source_aspect = width / height;
        let (frame_width, frame_height) = if source_aspect >= aspect {
            (width, width / aspect)
        } else {
            (height * aspect, height)
        };

        Self {
            source: (source_width.max(2), source_height.max(2)),
            aspect,
            max_short_side: frame_width.min(frame_height).round() as u32,
        }
    }

    pub fn long_over_short(&self) -> f64 {
        self.aspect.max(1.0 / self.aspect)
    }

    pub fn size_for(&self, short_side: u32) -> FrameSize {
        let short = short_side as f64;
        let (width, height) = if self.aspect >= 1.0 {
            (short * self.aspect, short)
        } else {
            (short, short / self.aspect)
        };

        let source_aspect = self.source.0 as f64 / self.source.1 as f64;
        let (picture_width, picture_height) = if source_aspect >= self.aspect {
            (width, width / source_aspect)
        } else {
            (height * source_aspect, height)
        };

        let frame = (even(width), even(height));
        FrameSize {
            frame,
            picture: (
                even(picture_width).min(frame.0),
                even(picture_height).min(frame.1),
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The defect this module replaces: a square bounding box turned every
    /// 1080p landscape clip into 1080x608 while the UI said "1080p".
    #[test]
    fn a_landscape_clip_keeps_its_full_width() {
        let shape = FrameShape::new("original", 1920, 1080);
        assert_eq!(shape.max_short_side, 1080);
        assert_eq!(shape.size_for(1080).frame, (1920, 1080));
        assert_eq!(shape.size_for(720).frame, (1280, 720));
    }

    #[test]
    fn a_phone_clip_is_measured_by_its_width() {
        let shape = FrameShape::new("original", 1080, 1920);
        assert_eq!(shape.max_short_side, 1080);
        assert_eq!(shape.size_for(1080).frame, (1080, 1920));
        assert_eq!(shape.size_for(480).frame, (480, 854));
    }

    #[test]
    fn vertical_export_of_a_landscape_clip_is_really_vertical() {
        let shape = FrameShape::new("vertical", 1920, 1080);
        let size = shape.size_for(1080);
        assert_eq!(size.frame, (1080, 1920));
        assert_eq!(size.picture, (1080, 608));
    }

    #[test]
    fn landscape_export_of_a_phone_clip_is_really_landscape() {
        let shape = FrameShape::new("landscape", 1080, 1920);
        let size = shape.size_for(1080);
        assert_eq!(size.frame, (1920, 1080));
        assert_eq!(size.picture, (608, 1080));
    }

    /// A 16:9 clip asked for as 16:9 must not gain bars from rounding.
    #[test]
    fn matching_aspect_has_no_bars() {
        for (width, height) in [(1920, 1080), (1366, 768), (854, 480), (1280, 720)] {
            let shape = FrameShape::new("original", width, height);
            let size = shape.size_for(shape.max_short_side);
            assert_eq!(size.frame, size.picture, "{width}x{height}");
        }
    }

    #[test]
    fn sides_are_always_even() {
        for (width, height) in [(1919, 1079), (853, 481), (641, 359), (3, 3), (500, 1111)] {
            for format in ["original", "landscape", "vertical"] {
                let shape = FrameShape::new(format, width, height);
                for short in [180, 361, 720, shape.max_short_side] {
                    let FrameSize { frame, picture } = shape.size_for(short);
                    for side in [frame.0, frame.1, picture.0, picture.1] {
                        assert!(
                            side >= 2 && side % 2 == 0,
                            "{width}x{height} {format} {short}"
                        );
                    }
                    assert!(picture.0 <= frame.0 && picture.1 <= frame.1);
                }
            }
        }
    }
}
