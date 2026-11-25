import { describe, expect, it } from "vitest";
import { firstNameFromEmail, usernameFromEmail } from "../username";

describe("usernameFromEmail", () => {
  it("title-cases the local part, split on separators", () => {
    expect(usernameFromEmail("tamoghna.das@school.in")).toBe("Tamoghna Das");
    expect(usernameFromEmail("RIYA_S@gmail.com")).toBe("Riya S");
    expect(usernameFromEmail("a-b.c@x.com")).toBe("A B C");
  });

  it("drops a +tag", () => {
    expect(usernameFromEmail("riya+jee@gmail.com")).toBe("Riya");
  });

  it("keeps digits", () => {
    expect(usernameFromEmail("student42@x.com")).toBe("Student42");
  });

  it("never returns an empty name", () => {
    expect(usernameFromEmail("")).toBe("there");
    expect(usernameFromEmail(null)).toBe("there");
    expect(usernameFromEmail("...@x.com")).toBe("...");
  });

  it("gives a first name for greetings", () => {
    expect(firstNameFromEmail("tamoghna.das@school.in")).toBe("Tamoghna");
  });
});
