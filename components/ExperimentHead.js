import Head from "next/head";
import ShareTags from "./ShareTags";
import shelf from "../data/experiments";

// An experiment page's head, read from its entry on the shelf. An unlisted
// page fails the build instead of shipping without a description or card.
export default function ExperimentHead({ href }) {
  const { title, description } = shelf.experimentAt(href);
  return (
    <>
      <Head>
        <title>{`${title} | Vanta`}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <ShareTags path={href} title={title} description={description} />
    </>
  );
}
