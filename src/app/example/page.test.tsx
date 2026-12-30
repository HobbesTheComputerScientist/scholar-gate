import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import ExamplePage from "./page";

const render = async (project?: string) =>
  renderToStaticMarkup(await ExamplePage({ searchParams: Promise.resolve({ project }) }));

it("says plainly that its studies are made up", async () => {
  const html = await render();
  expect(html).toContain("both studies are made up");
  expect(html.match(/\(made up\)/g)).toHaveLength(2);
});

it("leads back to the project it was opened from, and nowhere else", async () => {
  const id = "8c7f63ca-550d-4de2-afbd-87ab3ee95344";
  expect((await render(id)).match(new RegExp(`/projects/${id}`, "g"))).toHaveLength(2);
  expect(await render("//evil.example/x")).not.toContain("evil");
});
