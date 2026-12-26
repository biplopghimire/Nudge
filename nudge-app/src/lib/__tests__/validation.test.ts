import {
  type AuthFields,
  type AuthMode,
  formatCourseCode,
  isValidCourseCode,
  MAX_NAME,
  validateAuth as validate,
} from "../validation";

const valid = { name: "Sam Lee", email: "sam@andrew.cmu.edu", password: "longenough" };

const validateAuth = (mode: AuthMode, fields: AuthFields) => validate(mode, fields, "student");

describe("validateAuth", () => {
  it("accepts a complete sign-up", () => {
    expect(validateAuth("signUp", valid)).toEqual({});
  });

  it("flags badly formatted emails", () => {
    for (const email of ["sam", "sam@", "sam@cmu", "@cmu.edu", "sam lee@cmu.edu"]) {
      expect(validateAuth("signUp", { ...valid, email }).email).toMatch(/valid email/);
    }
  });

  it("asks for an email when it is blank", () => {
    expect(validateAuth("signUp", { ...valid, email: "  " }).email).toBe(
      "Enter your email address."
    );
  });

  it("flags passwords shorter than 8 characters on sign-up", () => {
    expect(validateAuth("signUp", { ...valid, password: "short" }).password).toBe(
      "Passwords need at least 8 characters (5 so far)."
    );
    expect(validateAuth("signUp", { ...valid, password: "" }).password).toMatch(/at least 8/);
  });

  it("requires a name on sign-up, up to the API's limit", () => {
    expect(validateAuth("signUp", { ...valid, name: "   " }).name).toBe("Enter your name.");
    expect(validateAuth("signUp", { ...valid, name: "x".repeat(MAX_NAME + 1) }).name).toMatch(
      /up to 100/
    );
  });

  it("only checks the email format and a non-empty password on sign-in", () => {
    expect(
      validateAuth("signIn", { name: "", email: "sam@andrew.cmu.edu", password: "x" })
    ).toEqual({});
    expect(validateAuth("signIn", { name: "", email: "sam@andrew.cmu.edu", password: "" })).toEqual(
      {
        password: "Enter your password.",
      }
    );
  });

  it("requires a plain Andrew email from students signing up", () => {
    for (const email of ["sam@gmail.com", "sam@cmu.edu", "sam+2@andrew.cmu.edu"]) {
      expect(validateAuth("signUp", { ...valid, email }).email).toMatch(/Andrew email/);
    }
    expect(validateAuth("signUp", { ...valid, email: " Sam@Andrew.CMU.edu " })).toEqual({});
  });

  it("lets teachers sign up, and existing accounts sign in, with any email", () => {
    const fields = { ...valid, email: "sam@gmail.com" };
    expect(validate("signUp", fields, "teacher")).toEqual({});
    expect(validateAuth("signIn", fields)).toEqual({});
  });
});

describe("formatCourseCode", () => {
  it("inserts the dash after the first two digits", () => {
    expect(formatCourseCode("6")).toBe("6");
    expect(formatCourseCode("67")).toBe("67");
    expect(formatCourseCode("672")).toBe("67-2");
    expect(formatCourseCode("67272")).toBe("67-272");
  });

  it("drops non-digits and anything past five digits", () => {
    expect(formatCourseCode("67 - 272")).toBe("67-272");
    expect(formatCourseCode("67-2729")).toBe("67-272");
  });

  it("lets the teacher backspace over the dash", () => {
    expect(formatCourseCode("67-")).toBe("67");
  });
});

describe("isValidCourseCode", () => {
  it("accepts only complete xx-xxx codes", () => {
    expect(isValidCourseCode("67-272")).toBe(true);
    for (const code of ["", "67", "67-27", "67272", "CS 101"]) {
      expect(isValidCourseCode(code)).toBe(false);
    }
  });
});
