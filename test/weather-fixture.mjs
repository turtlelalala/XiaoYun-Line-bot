import { shift } from "../src/calendar.mjs";
export function forecastSample(date, full = false) {
  const time = date ? [date] : ["2026-12-19", "2026-12-25", "2026-12-26", "2026-12-27"];
  const values = (v) => time.map(() => v);
  return Response.json({
    daily: {
      time,
      temperature_2m_min: values(13),
      temperature_2m_max: values(19),
      weather_code: values(80),
      precipitation_probability_max: values(85),
    },
    ...(full
      ? {
          hourly: {
            time: [
              ...Array.from({ length: 24 }, (_, i) => date + "T" + String(i).padStart(2, "0") + ":00"),
              shift(date, 1) + "T00:00",
            ],
            precipitation_probability: Array.from({ length: 25 }, (_, i) => (i % 2 ? 85 : 10)),
          },
        }
      : {}),
  });
}
