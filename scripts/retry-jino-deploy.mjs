// Called only after completion: rerunning from inside the deployment would race
// its still-running job and retain the failing runner for in-process retries.
export async function retryJinoDeploy({ github, context, core }) {
  const run = context.payload.workflow_run;
  const repository = `${context.repo.owner}/${context.repo.repo}`;
  if (
    !['failure', 'timed_out'].includes(run.conclusion) ||
    !Number.isInteger(run.run_attempt) ||
    run.run_attempt < 1 ||
    run.run_attempt >= 3 ||
    !['push', 'workflow_dispatch', 'schedule'].includes(run.event) ||
    run.head_repository?.full_name !== repository
  ) {
    core.info('No automatic deployment retry needed.');
    return;
  }

  const params = { ...context.repo, run_id: run.id };
  const { data: current } = await github.rest.actions.getWorkflowRun(params);
  if (
    current.status !== 'completed' ||
    !['failure', 'timed_out'].includes(current.conclusion) ||
    current.run_attempt !== run.run_attempt
  ) {
    core.info('The deployment attempt has already changed; skipping retry.');
    return;
  }

  const { data: branch } = await github.rest.repos.getBranch({
    ...context.repo,
    branch: run.head_branch,
  });
  if (branch.commit.sha !== run.head_sha) {
    core.info('The branch has a newer commit; skipping stale deployment.');
    return;
  }

  // All branches publish to the same target and share jino-production.
  const { data: latest } = await github.rest.actions.listWorkflowRuns({
    ...context.repo,
    workflow_id: run.workflow_id,
    per_page: 1,
  });
  if (latest.workflow_runs[0]?.id !== run.id) {
    core.info('A newer deployment exists; skipping superseded run.');
    return;
  }

  // rerun, rather than rerun-failed-jobs: all jobs must start from scratch.
  await github.rest.actions.reRunWorkflow(params);
  core.info(`Requested full deployment attempt ${run.run_attempt + 1}/3 for ${run.html_url}.`);
}
