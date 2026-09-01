function coerceNumber(str) {
  const cleaned = str.replace(/[,₹\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : str;
}
for (const v of ["1 jar", "3 Box", "25 bottle", "23 bottle", "10 bottle", "1 Jar", "6 Jar"]) {
  console.log(JSON.stringify(v), "-> current behavior:", JSON.stringify(coerceNumber(v)));
}
