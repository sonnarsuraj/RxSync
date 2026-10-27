/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests requiredPhoneSchema / firstZodErrorCode in src/lib/validators.ts.   Run: node scripts/test-required-phone.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const v = load("src/lib/validators.ts");

const run = (input) => {
  const r = v.requiredPhoneSchema.safeParse(input);
  return r.success ? { ok: true, value: r.data } : { ok: false, code: v.firstZodErrorCode(r.error) };
};

eq("a valid number passes", run("9876543210"), { ok: true, value: "9876543210" });
eq("spaces and dashes are tolerated", run("98765 43210"), { ok: true, value: "9876543210" });
eq("dashes are tolerated", run("9876-543-210"), { ok: true, value: "9876543210" });
eq("empty is 'required', not 'invalid'", run(""), { ok: false, code: "phoneRequired" });
eq("only spaces is 'required'", run("   "), { ok: false, code: "phoneRequired" });
eq("too short is 'invalid'", run("98765"), { ok: false, code: "invalidPhone" });
eq("must start with 6-9", run("5876543210"), { ok: false, code: "invalidPhone" });
eq("letters are invalid", run("98765abcde"), { ok: false, code: "invalidPhone" });
eq("11 digits is invalid", run("98765432101"), { ok: false, code: "invalidPhone" });
eq("a missing value (undefined) does not pass", v.requiredPhoneSchema.safeParse(undefined).success, false);

// The optional schema everything else uses is unchanged: empty and missing are still fine.
eq("optional schema still accepts empty", v.phoneSchema.safeParse("").success, true);
eq("optional schema still accepts missing", v.phoneSchema.safeParse(undefined).success, true);
eq("optional schema still rejects junk", v.phoneSchema.safeParse("123").success, false);

done();
