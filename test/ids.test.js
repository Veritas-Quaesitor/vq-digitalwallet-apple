const { createSdkRequestId } = require("../src/core/ids.ts");

describe("secure SDK request identifiers", () => {
  test("prefers the platform randomUUID implementation", () => {
    const crypto = {
      randomUUID: jest.fn(() => "12345678-1234-4567-8901-123456789012"),
      getRandomValues: jest.fn(),
    };

    expect(createSdkRequestId(crypto)).toBe(
      "12345678-1234-4567-8901-123456789012",
    );
    expect(crypto.getRandomValues).not.toHaveBeenCalled();
  });

  test("creates a UUID v4 from secure random bytes", () => {
    const crypto = {
      getRandomValues: jest.fn((bytes) => {
        bytes.set(Array.from({ length: 16 }, (_, index) => index));
        return bytes;
      }),
    };

    expect(createSdkRequestId(crypto)).toBe(
      "00010203-0405-4607-8809-0a0b0c0d0e0f",
    );
  });

  test("rejects environments without a secure random source", () => {
    expect(() => createSdkRequestId(undefined)).toThrow(
      expect.objectContaining({
        code: "UNSUPPORTED_ENVIRONMENT",
        category: "environment",
        retryable: false,
      }),
    );
  });
});
