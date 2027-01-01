# Protocol source excerpts

Code quoted from the reference implementations, as evidence for the packet layouts in the
[protocol notes](protocol-notes.md). The exact revisions are listed there under
[Sources](protocol-notes.md#sources).

## Time sync

**gohv `time_data_packet` (Rust)** — `src/protocol.rs:249-270`:

```rust
/// Build the 64-byte time data packet.
/// Report ID is 0x00 (not 0x04), with magic byte 0x5A.
pub fn time_data_packet(
    year: u16, month: u8, day: u8,
    hour: u8, minute: u8, second: u8,
) -> [u8; PACKET_LENGTH] {
    let mut pkt = [0u8; PACKET_LENGTH];
    pkt[0] = 0x00;                      // report ID
    pkt[1] = 0x01;                      // fixed
    pkt[2] = 0x5A;                      // magic marker
    pkt[3] = (year.saturating_sub(2000)) as u8;
    pkt[4] = month;
    pkt[5] = day;
    pkt[6] = hour;
    pkt[7] = minute;
    pkt[8] = second;
    pkt[9] = 0x00;
    pkt[10] = 0x04;                     // fixed
    pkt[PACKET_LENGTH - 2] = DELIMITER_HI; // 0xAA at byte 62
    pkt[PACKET_LENGTH - 1] = DELIMITER_LO; // 0x55 at byte 63
    pkt
}
```

**gohv `set_time` transaction (Rust)** — `src/usb.rs:232-245`:

```rust
/// Sync the keyboard's internal clock to the given time.
/// Protocol: START → TIME_CONFIGURE → TIME_DATA → SAVE
pub fn set_time(
    &self,
    year: u16, month: u8, day: u8,
    hour: u8, minute: u8, second: u8,
) -> Result<()> {
    self.send_feature(&start_packet())?;
    self.send_feature(&time_preamble_packet())?;
    self.send_feature(&time_data_packet(year, month, day, hour, minute, second))?;
    self.send_feature(&save_packet())?;
    std::thread::sleep(Duration::from_millis(100));
    Ok(())
}
```

**aks075 `time_sync` (Python)** — `aks075/protocol.py:43-97` (abridged):

```python
def time_sync(device, dt=None):
    if dt is None:
        dt = datetime.now()
    # Step 1: START
    device.send_feature_report(_cmd_packet(0x18))
    time.sleep(CMD_DELAY)
    # Step 2: TIME_CFG
    device.send_feature_report(_cmd_packet(0x28))
    _handshake(device)
    # Step 3: TIME_DATA
    data = bytearray(64)
    data[0] = 0x00   # Report ID for data packets
    data[1] = 0x01
    data[2] = 0x5A   # Time sync marker
    data[3] = dt.year - 2000
    data[4] = dt.month
    data[5] = dt.day
    data[6] = dt.hour
    data[7] = dt.minute
    data[8] = dt.second
    data[9] = 0x00
    data[10] = 0x04
    data[62] = 0xAA
    data[63] = 0x55
    device.send_feature_report(data)
    time.sleep(CMD_DELAY)
    # Step 4: SAVE
    device.send_feature_report(_cmd_packet(0x02, enable=False))
    _handshake(device)
```

## Static image upload, AKS075 framing

`aks075/protocol.py:122-181` (static image upload):

```python
def upload_image(device, rgb565_data):
    if len(rgb565_data) != 128 * 128 * 2:
        raise ValueError(f"Expected 32768 bytes of RGB565 data, got {len(rgb565_data)}")

    CHUNK_SIZE = 4096
    # Build payload: GIF header (1 frame, static) + pixel data
    gif_header = _build_gif_header(1)
    payload = bytearray(gif_header)
    payload.extend(rgb565_data)
    # Pad to chunk boundary with 0xFF
    total_chunks = (len(payload) + CHUNK_SIZE - 1) // CHUNK_SIZE
    payload.extend(b'\xff' * (total_chunks * CHUNK_SIZE - len(payload)))

    # Step 1: START (no enable flag)
    device.send_feature_report(_cmd_packet(0x18, enable=False))
    _handshake(device)
    # Step 2: IMAGE_CFG
    img_cfg = bytearray(64)
    img_cfg[0] = 0x04
    img_cfg[1] = 0x72
    img_cfg[2] = 0x03
    img_cfg[8] = total_chunks & 0xFF
    img_cfg[9] = (total_chunks >> 8) & 0xFF
    device.send_feature_report(img_cfg)
    _handshake(device)
    # Step 3: Send data chunks with per-chunk read-back
    for chunk_idx in range(total_chunks):
        offset = chunk_idx * CHUNK_SIZE
        chunk_data = bytes(payload[offset:offset + CHUNK_SIZE])
        device.send_data_report(chunk_data)
        ack = device.read_data_report(timeout_ms=300)
    # Step 4: SAVE (no FINISH)
    device.send_feature_report(_cmd_packet(0x02, enable=False))
    _handshake(device)
```

`aks075/protocol.py:100-119` (frame-header builder):

```python
def _build_gif_header(num_frames, delays_ms=None):
    """Build the 256-byte GIF header for the AKS075.
    From decompiled driver (FUN_00422b50):
      Byte 0:   frame count (uint8)
      Byte 1+i: per-frame delay (uint8, value = delay_ms / 2, min 1)
      Remaining: 0xFF padding
    """
    header = bytearray(b'\xff' * 256)
    header[0] = num_frames & 0xFF
    if delays_ms:
        for i, delay in enumerate(delays_ms):
            if 1 + i < 256:
                val = max(1, delay // 2)
                header[1 + i] = min(val, 255)
    else:
        header[1] = 0x00  # Static image: delay = 0
    return bytes(header)
```

## Static image upload, gohv framing

`gohv/src/usb.rs:181-230` (`upload_image`):

```rust
pub fn upload_image(&mut self, rgb565_data: &[u8]) -> Result<()> {
    assert_eq!(rgb565_data.len(), LCD_DATA_SIZE, "Image must be {} bytes", LCD_DATA_SIZE);
    let need_release = !self.data_iface_claimed;
    if need_release { self.claim_data_interface()?; }

    // Transaction: START → IMAGE_PREAMBLE → 9 chunks via interrupt OUT → FINISH
    self.send_feature(&start_packet())?;
    self.send_feature(&image_preamble_packet())?;

    // Split into 9 chunks of 4123 bytes (padded with 0xFF).
    // Each chunk is sent as 64-byte interrupt packets; the last packet of
    // each chunk is 27 bytes (short packet = chunk boundary delimiter).
    let chunks = split_image_data(rgb565_data);
    for (ci, chunk) in chunks.iter().enumerate() {
        for pkt in chunk.chunks(PACKET_LENGTH) {
            self.handle.write_interrupt(DATA_EP_OUT, pkt, TIMEOUT)?;
        }
        std::thread::sleep(Duration::from_millis(50));
    }

    self.send_feature(&finish_packet())?;
    // ...release / re-attach kernel driver...
    Ok(())
}
```

`gohv/src/protocol.rs:11-16, :226-239` (chunk constants + splitter):

```rust
pub const IMAGE_CHUNK_SIZE: usize = 4123;
pub const IMAGE_NUM_CHUNKS: usize = 9;
pub const LCD_WIDTH: u32 = 128;
pub const LCD_HEIGHT: u32 = 128;
pub const LCD_PIXELS: usize = (LCD_WIDTH * LCD_HEIGHT) as usize;
pub const LCD_DATA_SIZE: usize = LCD_PIXELS * 2; // RGB565 = 2 bytes per pixel

pub fn split_image_data(data: &[u8]) -> Vec<Vec<u8>> {
    let mut chunks = Vec::with_capacity(IMAGE_NUM_CHUNKS);
    for i in 0..IMAGE_NUM_CHUNKS {
        let start = i * IMAGE_CHUNK_SIZE;
        let mut chunk = vec![0xFFu8; IMAGE_CHUNK_SIZE];
        if start < data.len() {
            let end = (start + IMAGE_CHUNK_SIZE).min(data.len());
            let copy_len = end - start;
            chunk[..copy_len].copy_from_slice(&data[start..end]);
        }
        chunks.push(chunk);
    }
    chunks
}
```

## Animated GIF upload

`aks075/protocol.py:184-251` (`upload_gif`):

```python
def upload_gif(device, frames_rgb565, delays_ms):
    num_frames = len(frames_rgb565)
    if num_frames == 0:
        raise ValueError("No frames provided")
    if num_frames > 255:
        raise ValueError(f"Too many frames: {num_frames} (max 255)")
    if len(delays_ms) != num_frames:
        raise ValueError("Number of delays must match number of frames")

    frame_size = 128 * 128 * 2
    CHUNK_SIZE = 4096

    # Build complete payload: header + all frames
    gif_header = _build_gif_header(num_frames, delays_ms)
    payload = bytearray(gif_header)
    for frame in frames_rgb565:
        if len(frame) != frame_size:
            raise ValueError(f"Frame must be {frame_size} bytes, got {len(frame)}")
        payload.extend(frame)

    # Pad to chunk boundary with 0xFF
    total_chunks = (len(payload) + CHUNK_SIZE - 1) // CHUNK_SIZE
    payload.extend(b'\xff' * (total_chunks * CHUNK_SIZE - len(payload)))

    # Step 1: START (no enable flag - confirmed by USB capture)
    device.send_feature_report(_cmd_packet(0x18, enable=False))
    _handshake(device)
    # Step 2: IMAGE_CFG (sub=0x03, chunk count LE in bytes 8-9)
    img_cfg = bytearray(64)
    img_cfg[0] = 0x04
    img_cfg[1] = 0x72
    img_cfg[2] = 0x03
    img_cfg[8] = total_chunks & 0xFF
    img_cfg[9] = (total_chunks >> 8) & 0xFF
    device.send_feature_report(img_cfg)
    _handshake(device)
    # Step 3: Send data chunks with per-chunk read-back
    for chunk_idx in range(total_chunks):
        offset = chunk_idx * CHUNK_SIZE
        chunk_data = bytes(payload[offset:offset + CHUNK_SIZE])
        device.send_data_report(chunk_data)
        ack = device.read_data_report(timeout_ms=300)
    # Step 4: SAVE (no FINISH)
    device.send_feature_report(_cmd_packet(0x02, enable=False))
    _handshake(device)
```
