import { useMemo, useState } from "react";
import orbit from "../../lib/research/orbitLayout";
import styles from "../../styles/Research.module.css";

export default function OrbitMap({ graph, selectedId, onSelectNode }) {
  const [focusedId, setFocusedId] = useState(null);
  const centerId = graph.nodes.some((node) => node.id === focusedId) ? focusedId : selectedId;
  const { points, edges } = useMemo(() => orbit.orbitLayout(graph, centerId), [graph,centerId]);
  const center = points[0]?.node;
  const xy = new Map(points.map((point) => [point.node.id,point]));
  return <figure className={styles.orbitMap}>
    <svg viewBox="0 0 640 390" aria-hidden="true" focusable="false">
      {[0,1,2].map(i => <ellipse key={i} cx="320" cy="195" rx={79+i*78} ry={53+i*46} className={styles.orbitRing} />)}
      <path d="M24 195H616M320 24V366" className={styles.orbitRing} />
      {edges.map(({source,target},i) => {
        const a=xy.get(source), b=xy.get(target);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
          className={styles.orbitEdge} data-neighbor={source===centerId||target===centerId ? "true":undefined} />;
      })}
      {points.map(({node,x,y},i) => <circle key={node.id} cx={x} cy={y} r={i ? 3.8 : 9}
        className={styles.orbitPoint} data-type={node.type} data-focus={i===0 ? "true":undefined} />)}
    </svg>
    <figcaption>{points.length} of {graph.nodes.length} nodes in view. Lines show catalog connections, not evidence.</figcaption>
    <div className={styles.orbitControls}>
      <label>Center a node
        <select value={center?.id || ""} onChange={event => setFocusedId(event.target.value)}>
          {points.map(({node}) => <option key={node.id} value={node.id}>{node.label || node.id}</option>)}
        </select>
      </label>
      {center && <button type="button" onClick={() => onSelectNode(center.id)}>Open node details</button>}
    </div>
  </figure>;
}
