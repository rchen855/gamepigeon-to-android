// Timers for robot.js. Browsers slow a page's own timers when it is hidden, but not a worker's.
onmessage = e => { const [id, ms] = e.data; setTimeout(() => postMessage(id), ms); };
