import { describe, expect, it } from "vitest"
import { mediaPath } from "@/lib/product-image"

describe("mediaPath", () => {
  it("takes the path of the server's absolute URLs", () => {
    expect(mediaPath("https://localhost:7400/user-content/abc.jpg")).toBe("/user-content/abc.jpg")
    expect(mediaPath("/user-content/abc.jpg")).toBe("/user-content/abc.jpg")
  })

  it("encodes spaces and Vietnamese letters, keeps what is already encoded", () => {
    expect(mediaPath("/user-content/phở bò.jpg")).toBe("/user-content/ph%E1%BB%9F%20b%C3%B2.jpg")
    expect(mediaPath("https://pos.example.vn/user-content/phở bò.jpg")).toBe("/user-content/ph%E1%BB%9F%20b%C3%B2.jpg")
    expect(mediaPath("/user-content/a%20b.jpg")).toBe("/user-content/a%20b.jpg")
  })

  it("refuses what the server does not serve as media", () => {
    for (const url of [null, "", "https://bucket.s3.amazonaws.com/a.jpg", "/pos/v1/auth/me", "/user-content/a.jpg?x=1", "data:image/png;base64,AAAA"]) {
      expect(mediaPath(url)).toBeNull()
    }
  })
})
