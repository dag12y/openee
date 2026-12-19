/// <reference types="vite/client" />

// All four inference assets matched the local export on anonymous download.
const revision = '6bce8a4a86323a2fefe58df9cca3f8d72ce86d3f';
export const modelRoot = import.meta.env.DEV && import.meta.env.VITE_OPENEE_LOCAL_MODEL === '1'
  ? '/openee-ai/'
  : `https://huggingface.co/dag12yi/openee-ai/resolve/${revision}/`;
