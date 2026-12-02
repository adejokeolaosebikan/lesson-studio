import { describe, expect, it } from "vitest";
import { imageAddress, newImageName, parseImageParts, sniffImage, storagePath } from "./slide-images";
import { IMAGE_PATH } from "./extras";

const U = "3f2b6c1e-0a4d-4b8e-9c5a-1d2e3f4a5b6c";
const L = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

describe("sniffImage", () => {
  it("recognises png, jpeg and webp by how the file starts", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("webp");
  });
  it("rejects scripts, SVG and anything else", () => {
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });
});

describe("names and addresses", () => {
  it("makes a safe name of twelve characters", () => {
    const n = newImageName(() => 0.5);
    expect(n).toMatch(/^[a-z0-9]{12}$/);
  });
  it("builds an address that the slide will accept", () => {
    const name = newImageName();
    expect(IMAGE_PATH.test(imageAddress(U, L, name, "webp"))).toBe(true);
    expect(storagePath(U, L, name, "png")).toBe(`${U}/${L}/${name}.png`);
  });
  it("reads an address back, and refuses anything odd", () => {
    expect(parseImageParts(U, L, "abcd1234efgh.webp")).toEqual({ path: `${U}/${L}/abcd1234efgh.webp`, type: "image/webp" });
    expect(parseImageParts(U, L, "../secret.webp")).toBeNull();
    expect(parseImageParts("not-a-uuid", L, "abcd1234.webp")).toBeNull();
    expect(parseImageParts(U, L, "abcd1234.svg")).toBeNull();
  });
});
