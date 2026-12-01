import Head from "next/head";

const SITE_URL = "https://mitpress.vercel.app";
const IMAGE = `${SITE_URL}/og-vanta.jpg`;
const IMAGE_ALT =
  "Five notes. One chord. Christopher Woodyard's Vanta, with the Event Horizon Archive.";

// A page's canonical address and the card a shared link unfolds into: the
// page's own title and description over the site's image.
export default function ShareTags({ path, title, description }) {
  const url = `${SITE_URL}${path}`;
  return (
    <Head>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Vanta" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={IMAGE} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={IMAGE_ALT} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={IMAGE} />
    </Head>
  );
}
