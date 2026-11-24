#!/usr/bin/env python3
"""
Generates synthetic question images for testing the solve pipeline.

These stand in for real phone photos so the CLI has something to chew on from
the first run. They are NOT a substitute for real snaps: a genuine photo brings
perspective skew, uneven lighting, shadow from the phone itself and JPEG noise
that a rendered page does not. Drop your own into fixtures/ as well.

    python3 scripts/make-fixtures.py
"""
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / "fixtures"
W, H = 1240, 1000
SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"
SERIF_B = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"

QUESTIONS = {
    "physics-incline-jee-main": [
        ("b", "Q.14  A block of mass m = 2.0 kg rests on a rough inclined"),
        ("r", "plane of inclination 30 degrees. The coefficient of static"),
        ("r", "friction between the block and the plane is 0.40."),
        ("", ""),
        ("r", "(a) Determine whether the block remains at rest."),
        ("r", "(b) Find the magnitude of the frictional force acting on it."),
        ("", ""),
        ("r", "Take g = 9.8 m/s^2.                                [4 marks]"),
    ],
    "maths-quadratic-board": [
        ("b", "Q.7  Find the values of k for which the quadratic equation"),
        ("", ""),
        ("r", "            (k - 1)x^2 - 6x + (k + 2) = 0"),
        ("", ""),
        ("r", "has two distinct real roots. Sketch the region of the"),
        ("r", "discriminant as a function of k.                   [5 marks]"),
    ],
    "chemistry-equilibrium-mcq": [
        ("b", "Q.22  For the reaction  N2(g) + 3H2(g) <=> 2NH3(g)"),
        ("", ""),
        ("r", "1.00 mol of N2 and 3.00 mol of H2 are placed in a 2.0 L"),
        ("r", "vessel. At equilibrium 0.60 mol of NH3 is present."),
        ("r", "The value of Kc is closest to:"),
        ("", ""),
        ("r", "   (A) 0.21          (B) 0.52"),
        ("r", "   (C) 1.49          (D) 3.764"),
    ],
    "maths-integral-jee-advanced": [
        ("b", "Q.31  Evaluate the definite integral"),
        ("", ""),
        ("r", "        I = integral from 0 to pi/2 of"),
        ("r", "              ( sin x ) / ( sin x + cos x ) dx"),
        ("", ""),
        ("r", "Hence prove that I = pi/4, and state the symmetry"),
        ("r", "property of definite integrals that you used."),
    ],
    "physics-circuit-two-questions": [
        ("b", "Q.9  In the circuit shown, a 12 V battery of negligible"),
        ("r", "internal resistance is connected to resistors"),
        ("r", "R1 = 4 ohm and R2 = 6 ohm joined in series."),
        ("r", "Find the current drawn from the battery and the"),
        ("r", "potential difference across R2."),
        ("", ""),
        ("b", "Q.10  The same two resistors are now reconnected in"),
        ("r", "parallel across the same battery. Calculate the new"),
        ("r", "total current and the power dissipated in R1."),
    ],
    "physics-optics-blurry": [
        ("b", "Q.18  An object 3.0 cm tall is placed 20 cm in front of a"),
        ("r", "converging lens of focal length 15 cm."),
        ("", ""),
        ("r", "(a) Find the position and height of the image."),
        ("r", "(b) Draw a ray diagram to scale."),
        ("r", "(c) State whether the image is real or virtual."),
    ],
}


def render(name, lines, blur=0.0, rotate=0.0, noise=0, dim=1.0):
    img = Image.new("RGB", (W, H), (252, 251, 248))
    d = ImageDraw.Draw(img)
    body = ImageFont.truetype(SERIF, 34)
    bold = ImageFont.truetype(SERIF_B, 34)

    # Faint ruled lines, as on exam paper.
    for y in range(150, H - 60, 58):
        d.line([(70, y), (W - 70, y)], fill=(232, 232, 226), width=1)

    y = 150
    for style, text in lines:
        if text:
            d.text((90, y), text, font=bold if style == "b" else body, fill=(26, 26, 32))
        y += 58

    # Simulate the artefacts of an actual phone capture.
    if rotate:
        img = img.rotate(rotate, resample=Image.BICUBIC, fillcolor=(248, 247, 244), expand=False)
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(blur))
    if noise:
        px = img.load()
        rnd = random.Random(7)
        for _ in range(noise):
            x, yy = rnd.randrange(W), rnd.randrange(H)
            v = rnd.randint(-26, 26)
            r, g, b = px[x, yy]
            px[x, yy] = (max(0, min(255, r + v)), max(0, min(255, g + v)), max(0, min(255, b + v)))
    if dim != 1.0:
        img = Image.eval(img, lambda v: int(v * dim))

    path = OUT / f"{name}.jpg"
    img.save(path, "JPEG", quality=86)
    print(f"  {path.name}  {path.stat().st_size // 1024}KB")


def main():
    OUT.mkdir(exist_ok=True)
    print("fixtures:")
    render("physics-incline-jee-main", QUESTIONS["physics-incline-jee-main"], rotate=-0.7, noise=9000)
    render("maths-quadratic-board", QUESTIONS["maths-quadratic-board"], rotate=0.5, noise=6000)
    render("chemistry-equilibrium-mcq", QUESTIONS["chemistry-equilibrium-mcq"], noise=5000)
    render("maths-integral-jee-advanced", QUESTIONS["maths-integral-jee-advanced"], rotate=0.3, noise=7000)
    render("physics-circuit-two-questions", QUESTIONS["physics-circuit-two-questions"], noise=6000)
    # The deliberately bad one: the router should bump this up a tier.
    render("physics-optics-blurry", QUESTIONS["physics-optics-blurry"], blur=2.6, rotate=-1.8, noise=22000, dim=0.82)


if __name__ == "__main__":
    main()
