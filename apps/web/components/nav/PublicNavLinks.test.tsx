// @vitest-environment jsdom
import { usePathname } from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PublicNavLinks } from "./PublicNavLinks";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

it.each([
  ["/", ["Home"]],
  ["/methodology", ["Methodology"]],
  ["/contact", ["Contact Us"]],
  ["/contact/tickets", ["Contact Us"]],
  ["/become-a-recruiter", ["Become a Recruiter"]],
  ["/contact-us", []],
  ["/workspace", []],
] as const)("marks the current public link on %s", (pathname, expected) => {
  vi.mocked(usePathname).mockReturnValue(pathname);
  const nav = document.createElement("nav");
  nav.innerHTML = renderToStaticMarkup(<PublicNavLinks />);
  const current = nav.querySelectorAll('a[aria-current="page"]');
  expect(Array.from(current, (link) => link.textContent)).toEqual(expected);
});
