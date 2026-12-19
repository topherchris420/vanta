import ExperimentHead from "../components/ExperimentHead";
import { ExperimentNav, ExperimentNext } from "../components/ExperimentFrame";
import Collection from "../components/autopoiesis/Collection";
import styles from "../styles/Autopoiesis.module.css";

export default function Autopoiesis() {
  return (
    <>
      <ExperimentHead href="/autopoiesis" />
      <main className={styles.page}>
        <ExperimentNav href="/autopoiesis" />
        <Collection />
        <ExperimentNext href="/autopoiesis" />
      </main>
    </>
  );
}
