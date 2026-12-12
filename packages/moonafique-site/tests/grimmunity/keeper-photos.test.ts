import { expect, it } from "vitest";
import { visiblePhoto } from "../../lib/grimmunity/keeper-releases";

it.each([
  ["2026-11-15", "2027-01-15T07:00:00Z"],
  ["2026-12-31", "2027-02-28T07:00:00Z"],
  ["2027-12-31", "2028-02-29T07:00:00Z"],
  ["2027-02-18", "2027-04-18T06:00:00Z"],
])("keeps the %s photo private for two Boise calendar months", (releasedOn, boundary) => {
  const photo = { src: "/private-example.jpg", releasedOn };
  expect(visiblePhoto(photo, new Date(Date.parse(boundary) - 1))).toBeUndefined();
  expect(visiblePhoto(photo, new Date(boundary))).toBe(photo.src);
  expect(visiblePhoto(undefined, new Date(boundary))).toBeUndefined();
});

it("withholds a photo with an invalid release date", () => {
  expect(visiblePhoto({ src: "/unreleased.jpg", releasedOn: "2026-02-30" }, new Date("2027-05-20"))).toBeUndefined();
});
