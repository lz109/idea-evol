import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('deployment', Path(__file__).parents[1] / 'deploy/pull-deploy.py')
deployment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployment)

class DeploymentGateTests(unittest.TestCase):
    def check_gate(self, conclusion=None, job='queued', event='push', deployed=False):
        sha = 'a' * 40
        candidate = dict(id=1, run_attempt=1, run_number=1, head_sha=sha,
                         head_branch='main', event=event, conclusion=conclusion)
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            if deployed:
                (base/'state.json').write_text(json.dumps({'deployed':sha}))
            def api(path):
                return {'jobs':[{'name':'test','conclusion':job}]} if path.endswith('/jobs') else {'workflow_runs':[candidate]}
            with patch.object(deployment,'BASE',base), patch.object(deployment,'api',side_effect=api), patch.object(deployment,'run') as run:
                deployment.main()
                run.assert_not_called()
    def test_failed_tests_never_deploy(self):
        self.check_gate(conclusion='failure',job='failure')
    def test_pending_tests_never_deploy(self):
        self.check_gate(job=None)
    def test_pull_requests_never_deploy(self):
        self.check_gate(event='pull_request',job='success')
    def test_already_deployed_commit_is_noop(self):
        self.check_gate(job='success',deployed=True)

if __name__ == '__main__':
    unittest.main()
