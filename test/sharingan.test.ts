import { describe, expect, it } from "vitest";
import { createTomoeSpin, sharinganEyes, tomoePoints } from "../src/core/sharingan";

type P = { x: number; y: number };
const RIGHT_CONTOUR = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const LEFT_CONTOUR = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];

// Every landmark i sits at (i / 1000, i / 2000) unless an iris overrides it, so each contour point is traceable.
function face(iris468: P, iris473: P, ringA: number, ringB: number): P[] {
  const points: P[] = Array.from({ length: 478 }, (_, i) => ({ x: i / 1000, y: i / 2000 }));
  const iris = (center: number, c: P, r: number) => {
    points[center] = c;
    points[center + 1] = { x: c.x + r, y: c.y };
    points[center + 2] = { x: c.x, y: c.y + r };
    points[center + 3] = { x: c.x - r, y: c.y };
    points[center + 4] = { x: c.x, y: c.y - r };
  };
  iris(468, iris468, ringA);
  iris(473, iris473, ringB);
  return points;
}

describe("sharinganEyes", () => {
  const f = face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.02);

  it("returns nothing at glow 0 or below", () => {
    expect(sharinganEyes(f, 1000, 1000, 0)).toEqual([]);
    expect(sharinganEyes(f, 1000, 1000, -0.2)).toEqual([]);
  });

  it("returns nothing without iris points", () => {
    expect(sharinganEyes(f.slice(0, 477), 1000, 1000, 1)).toEqual([]);
    expect(sharinganEyes([], 1000, 1000, 1)).toEqual([]);
  });

  it("centers each eye on its iris and sizes it to the iris ring, with no scale", () => {
    const [a, b] = sharinganEyes(f, 1000, 800, 1);
    expect([a.x, a.y]).toEqual([400, 400]);
    expect([b.x, b.y]).toEqual([600, 400]);
    // Ring 0.01 is 10 px across x and 8 px across y on 1000x800: mean 9 px. Ring 0.02: mean 18 px.
    expect(a.radius).toBeCloseTo(9);
    expect(b.radius).toBeCloseTo(18);
  });

  it("pairs iris 468 with the 33 contour and 473 with the 362 contour, in order, in pixels", () => {
    const [a, b] = sharinganEyes(f, 1000, 800, 1);
    const near = (got: P[], ids: number[]) => {
      expect(got).toHaveLength(ids.length);
      ids.forEach((i, k) => {
        expect(got[k].x).toBeCloseTo(i);
        expect(got[k].y).toBeCloseTo(i * 0.4);
      });
    };
    near(a.contour, RIGHT_CONTOUR);
    near(b.contour, LEFT_CONTOUR);
  });

  it("caps alpha at 1 and follows the glow below it", () => {
    expect(sharinganEyes(f, 1000, 1000, 0.3).map((e) => e.alpha)).toEqual([0.3, 0.3]);
    expect(sharinganEyes(f, 1000, 1000, 1.5).map((e) => e.alpha)).toEqual([1, 1]);
  });
});

describe("createTomoeSpin", () => {
  it("starts at 0 and turns 1.5 times a second at full glow", () => {
    const spin = createTomoeSpin();
    expect(spin.update(1000, 1)).toBe(0);
    expect(spin.update(1050, 1)).toBeCloseTo(3 * Math.PI * 0.05);
    expect(spin.update(1100, 1)).toBeCloseTo(3 * Math.PI * 0.1);
  });

  it("scales the speed with the glow and stops at glow 0", () => {
    const spin = createTomoeSpin();
    spin.update(0, 0.5);
    expect(spin.update(100, 0.5)).toBeCloseTo(3 * Math.PI * 0.05);
    expect(spin.update(200, 0)).toBeCloseTo(3 * Math.PI * 0.05);
  });

  it("clamps a stall to 100 ms and ignores a clock going back", () => {
    const spin = createTomoeSpin();
    spin.update(0, 1);
    expect(spin.update(5000, 1)).toBeCloseTo(3 * Math.PI * 0.1);
    expect(spin.update(4000, 1)).toBeCloseTo(3 * Math.PI * 0.1);
    expect(spin.update(4050, 1)).toBeCloseTo(3 * Math.PI * 0.15);
  });
});

describe("tomoePoints", () => {
  it("places 3 tomoe at 0.55 of the radius, 120 degrees apart from the angle", () => {
    const pts = tomoePoints(100, 50, 20, 0);
    expect(pts).toHaveLength(3);
    expect(pts[0].x).toBeCloseTo(111);
    expect(pts[0].y).toBeCloseTo(50);
    expect(pts[1].x).toBeCloseTo(100 - 5.5);
    expect(pts[1].y).toBeCloseTo(50 + 11 * Math.sin((2 * Math.PI) / 3));
    expect(pts[2].x).toBeCloseTo(100 - 5.5);
    expect(pts[2].y).toBeCloseTo(50 - 11 * Math.sin((2 * Math.PI) / 3));
  });

  it("rotates with the angle", () => {
    const [p] = tomoePoints(0, 0, 20, Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(11);
  });
});
