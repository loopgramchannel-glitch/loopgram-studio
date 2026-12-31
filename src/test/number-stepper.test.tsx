// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { NumberStepper, settle } from "@/components/NumberStepper";

const LABEL = "One ad every … Shorts";

function Harness() {
  const [n, setN] = useState(3);
  return (
    <>
      <NumberStepper label={LABEL} min={3} max={50} value={n} onChange={setN} />
      <output data-testid="saved">{n}</output>
    </>
  );
}

describe("Studio number boxes", () => {
  it("can be emptied and retyped without jumping back to the lowest number", () => {
    render(<Harness />);
    const box = screen.getByLabelText(LABEL, { exact: true }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "" } });
    expect(box.value).toBe("");
    expect(screen.getByTestId("saved").textContent).toBe("3");
    fireEvent.change(box, { target: { value: "8" } });
    expect(box.value).toBe("8");
    expect(screen.getByTestId("saved").textContent).toBe("8");
  });

  it("keeps the saved number inside the allowed range and snaps the box on leaving", () => {
    render(<Harness />);
    const box = screen.getByLabelText(LABEL, { exact: true }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "99" } });
    expect(screen.getByTestId("saved").textContent).toBe("50");
    fireEvent.blur(box);
    expect(box.value).toBe("50");
    fireEvent.change(box, { target: { value: "1" } });
    expect(screen.getByTestId("saved").textContent).toBe("3");
  });

  it("steps with + and − and stops at the limits", () => {
    render(<Harness />);
    const box = screen.getByLabelText(LABEL, { exact: true }) as HTMLInputElement;
    const lower = screen.getByRole("button", { name: `Lower: ${LABEL}` }) as HTMLButtonElement;
    expect(lower.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: `Raise: ${LABEL}` }));
    fireEvent.click(screen.getByRole("button", { name: `Raise: ${LABEL}` }));
    expect(box.value).toBe("5");
    fireEvent.click(lower);
    expect(screen.getByTestId("saved").textContent).toBe("4");
  });

  it("settle() falls back when the box is empty", () => {
    expect(settle("", 3, 50, 8)).toBe(8);
    expect(settle("12", 3, 50, 8)).toBe(12);
    expect(settle("0", 4, 60, 12)).toBe(4);
  });
});
