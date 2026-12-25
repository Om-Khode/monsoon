import { JOBS } from './bake.js';

onmessage = ({ data: { job, given } }) => {
  const made = JOBS[job](given);
  postMessage(made, [made.buffer]);
};
