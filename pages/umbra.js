import Head from "next/head";

export default function PreviousWindowAddress() {
  return (
    <>
      <Head>
        <title>Altma | Vanta</title>
        <meta name="robots" content="noindex" />
        <meta httpEquiv="refresh" content="0; url=/altma" />
      </Head>
      <main><a href="/altma">Continue to Altma</a></main>
    </>
  );
}
