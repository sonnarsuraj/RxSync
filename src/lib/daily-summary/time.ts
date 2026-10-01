// "23:00" -> "11:00 PM". Shared by the admin page (server) and its client rows.
export function timeLabel(value: string) {
  const [h, m] = value.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}
