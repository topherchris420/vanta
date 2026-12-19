const wave = (frequency, y, amplitude, phase = 0) =>
  Array.from({ length: 73 }, (_, x) => {
    const t = x / 72;
    return `${x ? "L" : "M"}${4 + x} ${(y + amplitude * Math.sin(Math.PI * t) * Math.sin(frequency * Math.PI * t + phase)).toFixed(1)}`;
  }).join(" ");

const etchings = {
  "/autopoiesis": [
    "M13 27 26 14 42 7 67 19 54 32 38 39ZM13 27l16-6 17-6-4-8m25 12-16 6-17 6 4 8M26 14l20 1 5 10m3 7-20-1-5-10",
    "M29 21l15-2-10 12m17-6-15 2 10-12M5 34 21 28m38-10 16-6",
    "M4 17Q16 1 26 12 18 19 4 17Zm72 12Q64 45 54 34q8-7 22-5M16 10v6m48 14v6",
  ],
  "/monochord": ["M4 23H76M4 12v22m72-22v22M45 15v16", wave(4,23,8), wave(2,23,11)],
  "/second-hearing": [wave(10,14,7), wave(10,34,7,1.2), "M40 3v42"],
  "/returning-note": [wave(6,14,6), wave(8,34,7), "M32 8V40m15-7 7 7 7-7m-7 7V23"],
  "/seventy-two": ["M40 4l20 19-20 19-20-19zM40 8v30M26 23h28m-24-10 20 20m0-20L30 33", "M10 18v10m60-10v10"],
  "/riemann": ["M4 35H76m-63 0V25m8 10V13m8 22V28m10 7V8m7 27V23m11 12V16m11 19V4m6 31V25", wave(7,20,5)],
  "/nine-fourths": ["M5 11h22v22H5zM12 11v22m8-22v22M5 18h22M5 26h22m26-15h22v22H53zm7 0v22m8-22v22m-15-15h22m-22 8h22M33 22h13m-5-5 5 5-5 5"],
  "/research/sum-first": [wave(4,16,11), wave(8,26,6), wave(12,35,4), "M5 42h70"],
  "/research/listening-to-control": ["M4 32h72M4 38L17 11l8 16 10-8 7 5 17-2h17M4 39l11-6 12-24 9 36 10-26 13 4h17M4 42l19-7 13-6 19-4 21-2"],
};

export function ExperimentEtching({ href }) {
  const paths = etchings[href];
  if (!paths) return null;
  return <svg aria-hidden="true" viewBox="0 0 80 46" fill="none" stroke="currentColor" strokeWidth="1.4">
    <path d="M1 8V1h7m71 7V1h-7M1 38v7h7m71-7v7h-7" opacity=".4" />
    {paths.map((path,index) => <path key={path} d={path} opacity={1-index*.18} />)}
  </svg>;
}
