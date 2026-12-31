import { collectDaily } from "./ccusage-daily.mjs";
import * as github from "./github.mjs";
import { buildActivities, keepHighest, mergeMachines, sharedDays } from "./heatmap-data.mjs";
import { machineFile, pickMachineName } from "./machine-name.mjs";

const MERGED = "data.json";
const isMachineFile = (name) => /^data-.+\.json$/.test(name);
const toText = (days) => JSON.stringify(days, null, 2);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Two computers can finish a session at the same moment. GitHub rejects the
// second write, so read everything again and redo the merge.
function retryOnConflict(step, wait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return step();
    } catch (err) {
      if (!(err instanceof github.ConflictError) || attempt === 5) throw err;
      wait(attempt * 500 + Math.random() * 1000);
    }
  }
}

/**
 * Upload this computer's usage, then rebuild data.json from every computer's file.
 * Any read that fails stops the upload: skipping a file would drop its days.
 */
export function upload({
  repo, name, since, until,
  log = () => {}, gh = github, collect = collectDaily, pickName = pickMachineName, wait = sleepSync,
}) {
  const fresh = buildActivities(collect({ since, until, log }));

  const readDays = (file, sha) => {
    const days = JSON.parse(gh.readBlob(repo, sha));
    if (!Array.isArray(days)) throw new Error(`public/${file} in ${repo} is not a list of days`);
    return days;
  };

  const { machine, mine } = retryOnConflict(() => {
    const files = gh.listPublic(repo);
    const machine = pickName({ explicit: name, files: [...files.keys()] });
    const file = machineFile(machine);
    const sha = files.get(file);

    if (!sha) {
      for (const [other, otherSha] of files) {
        if (isMachineFile(other) && sharedDays(readDays(other, otherSha), fresh) > 0) {
          throw new Error(
            `public/${other} already holds this computer's usage, so a new ${file} would count it twice. ` +
              `Run again with --name ${other.slice("data-".length, -".json".length)}`,
          );
        }
      }
    }

    const previous = sha ? readDays(file, sha) : [];
    const mine = keepHighest(previous, fresh);
    if (toText(previous) === toText(mine)) {
      log(`public/${file} is already up to date`);
    } else {
      gh.putPublic(repo, file, toText(mine), sha);
      log(`Pushed public/${file} to ${repo}`);
    }
    return { machine, mine };
  }, wait);

  retryOnConflict(() => {
    const files = gh.listPublic(repo);
    const own = machineFile(machine);
    const others = [...files].filter(([file]) => isMachineFile(file) && file !== own);
    const merged = mergeMachines([mine, ...others.map(([file, sha]) => readDays(file, sha))]);
    const sha = files.get(MERGED);
    if (sha && toText(readDays(MERGED, sha)) === toText(merged)) {
      log(`public/${MERGED} is already up to date`);
      return;
    }
    gh.putPublic(repo, MERGED, toText(merged), sha);
    log(`Pushed public/${MERGED} to ${repo} (${others.length + 1} computer(s))`);
  }, wait);

  return { machine };
}
