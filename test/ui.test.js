const { mountApplePayButton } = require("../src/ui/button.ts");

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("optional v2 Apple Pay button helper", () => {
  test("mounts, updates, disables, and unmounts one exact listener", async () => {
    const container = { appendChild: jest.fn(), ownerDocument: document };
    const firstClick = jest.fn();
    const secondClick = jest.fn();
    const handle = mountApplePayButton(container, {
      buttonStyle: "white-outline",
      buttonType: "pay",
      locale: "en-ZA",
      cspNonce: "nonce-123",
      onClick: firstClick,
    });

    expect(container.appendChild).toHaveBeenCalledWith(handle.element);
    expect(handle.element.getAttribute("buttonstyle")).toBe("white-outline");
    expect(handle.element.getAttribute("nonce")).toBe("nonce-123");
    handle.element.click();
    await flushPromises();
    expect(firstClick).toHaveBeenCalledTimes(1);

    handle.update({
      buttonStyle: "black",
      buttonType: "buy",
      disabled: true,
      cspNonce: "",
      onClick: secondClick,
    });
    expect(handle.element.getAttribute("buttonstyle")).toBe("black");
    expect(handle.element.getAttribute("aria-disabled")).toBe("true");
    expect(handle.element.hasAttribute("nonce")).toBe(false);
    handle.element.click();
    expect(secondClick).not.toHaveBeenCalled();

    handle.update({ disabled: false });
    handle.element.click();
    await flushPromises();
    expect(secondClick).toHaveBeenCalledTimes(1);

    handle.unmount();
    handle.unmount();
    expect(handle.element.remove).toHaveBeenCalledTimes(1);
    expect(() => handle.update({ disabled: true })).toThrow(/unmounted/i);
  });

  test("routes synchronous and asynchronous click failures to onError", async () => {
    const container = { appendChild: jest.fn(), ownerDocument: document };
    const onError = jest.fn();
    const handle = mountApplePayButton(container, {
      onClick: () => Promise.reject(new Error("async failure")),
      onError,
    });

    handle.element.click();
    await flushPromises();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({
      message: "async failure",
    }));

    handle.update({
      onClick: () => {
        throw new Error("sync failure");
      },
    });
    handle.element.click();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({
      message: "sync failure",
    }));
  });

  test("validates the DOM target and presentation options", () => {
    document.getElementById.mockReturnValueOnce(null);
    expect(() => mountApplePayButton("missing-container", {
      onClick: () => undefined,
    })).toThrow(/container/i);
    expect(() => mountApplePayButton(document.body, {
      buttonStyle: "rainbow",
      onClick: () => undefined,
    })).toThrow(/style/i);
    expect(() => mountApplePayButton(document.body, {
      locale: "not a locale!",
      onClick: () => undefined,
    })).toThrow(/locale/i);
  });
});
