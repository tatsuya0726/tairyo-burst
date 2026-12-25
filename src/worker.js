import { bakeData } from './bake.js';
self.onmessage = ({ data: { n, id, gold } }) => { const d = bakeData(id, gold); self.postMessage({ n, d }, [d.col.buffer, d.bmp.buffer, ...(d.emi ? [d.emi.buffer] : [])]); };
