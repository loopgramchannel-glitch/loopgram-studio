// Step 7: a video's topics are links. The 30 most used open their page, the others open a search.
import { cleanup, render, screen } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: [{ tag: "nba", count: 10 }] }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    search,
    children,
  }: PropsWithChildren<{ to: string; params?: { tag: string }; search?: { q: string } }>) => (
    <a href={to.replace("$tag", params?.tag ?? "") + (search ? `?q=${search.q}` : "")}>{children}</a>
  ),
}));
import { TagLinks } from "@/components/TagLinks";

afterEach(cleanup);

it("links a top topic to its page and any other topic to a search", () => {
  render(<TagLinks tags={["nba", "vogue"]} />);
  expect(screen.getByRole("link", { name: "#nba" })).toHaveAttribute("href", "/tag/nba");
  expect(screen.getByRole("link", { name: "#vogue" })).toHaveAttribute("href", "/search?q=vogue");
});
it("shows a topic too short to search for without a dead link", () => {
  render(<TagLinks tags={["dj"]} />);
  expect(screen.getByText("#dj")).toBeInTheDocument();
  expect(screen.queryByRole("link")).toBeNull();
});
it("takes no space when a video has no topics", () => {
  const { container } = render(<TagLinks tags={[]} />);
  expect(container).toBeEmptyDOMElement();
});
