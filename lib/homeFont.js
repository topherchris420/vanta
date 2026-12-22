import localFont from "next/font/local";

// Science Gothic, one variable file for the whole home page. Width is a real
// axis here: 200 is a whole string and 75 is three eighths of one.
const science = localFont({
  src: "../styles/fonts/science-gothic-latin.woff2",
  weight: "300 800",
  declarations: [{ prop: "font-stretch", value: "50% 200%" }],
  variable: "--font-science",
  display: "swap",
});

export default science;
