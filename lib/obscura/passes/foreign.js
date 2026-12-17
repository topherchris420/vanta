// The foreign layer: a canvas another renderer has just drawn (objects
// Obscura does not translate), copied into a texture for the output pass.
export class ForeignPass {
  constructor(device) {
    this.device = device;
    this.texture = null;
    this.view = null;
    const blank = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING, label: "no foreign layer" });
    this.blank = blank.createView();
    this.blankTexture = blank;
  }

  // Copy `source` (a canvas) and return the view to composite.
  upload(source) {
    const width = source.width;
    const height = source.height;
    if (!this.texture || this.texture.width !== width || this.texture.height !== height) {
      this.texture?.destroy();
      this.texture = this.device.createTexture({
        size: [width, height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        label: "foreign layer",
      });
      this.view = this.texture.createView();
    }
    this.device.queue.copyExternalImageToTexture({ source }, { texture: this.texture }, [width, height]);
    return this.view;
  }

  dispose() {
    this.texture?.destroy();
    this.blankTexture.destroy();
  }
}
