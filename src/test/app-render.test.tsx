import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "../App";

describe("App smoke render", () => {
  it("renders landing page without crashing", async () => {
    render(<App />);
    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading.textContent).toContain("Your device,");
    expect(screen.getByText(/51 precision Android tools/i)).toBeTruthy();
  });
});
