import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from backend.app.services import document_service


class AIQueueTest(unittest.TestCase):
    """AI 서버가 한 번에 하나만 처리하므로 백엔드도 분석 요청을 하나씩 차례로 보내야 한다."""

    def _drain(self):
        # 대기열은 작업자가 하나라서 빈 작업이 끝나면 앞의 작업도 모두 끝난 것이다.
        document_service._AI_QUEUE.submit(lambda: None).result(timeout=5)

    def test_runs_one_version_at_a_time_in_order(self):
        lock = threading.Lock()
        running, peak, order = 0, 0, []

        def fake_run(settings, version_id):
            nonlocal running, peak
            with lock:
                running += 1
                peak = max(peak, running)
            time.sleep(0.02)
            order.append(version_id)
            with lock:
                running -= 1

        versions = [uuid4() for _ in range(5)]
        with patch.object(document_service, "run_processing", side_effect=fake_run):
            started = time.monotonic()
            document_service.process_versions(None, versions)
            # 넣는 쪽은 기다리지 않고 바로 돌아와야 요청 처리 스레드를 붙잡지 않는다.
            self.assertLess(time.monotonic() - started, 0.05)
            self._drain()

        self.assertEqual(order, versions)
        self.assertEqual(peak, 1)

    def test_failure_does_not_stop_next_version(self):
        done = []

        def fake_run(settings, version_id):
            if not done:
                done.append("failed")
                raise RuntimeError("db down")
            done.append(version_id)

        second = uuid4()
        with patch.object(document_service, "run_processing", side_effect=fake_run):
            with self.assertLogs("backend.app.services.document_service", "ERROR"):
                document_service.process_version(None, uuid4())
                document_service.process_version(None, second)
                self._drain()

        self.assertEqual(done, ["failed", second])


if __name__ == "__main__":
    unittest.main()
