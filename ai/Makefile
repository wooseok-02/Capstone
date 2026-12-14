.PHONY: test-local

test-local:
	python -m pytest -q --disable-warnings test/test_embedding_pipeline.py

.PHONY: test-compare

test-compare:
	python -m pytest -q --disable-warnings test/test_embedding_pipeline.py --compare-modal


-include .env

SSH_SOCKET := /tmp/knowledge-pet-$(shell id -u).sock

.PHONY: tunnel tunnel-stop tunnel-status test-db test

tunnel:
	@if ssh -S "$(SSH_SOCKET)" -O check -p $(SSH_PORT) $(SSH_USER)@$(SSH_HOST) >/dev/null 2>&1; then \
		echo "SSH tunnel already connected."; \
	else \
		echo "Connecting SSH tunnel..."; \
		ssh -f -N -M \
			-S "$(SSH_SOCKET)" \
			-o ExitOnForwardFailure=yes \
			-o ServerAliveInterval=30 \
			-o ServerAliveCountMax=3 \
			-p $(SSH_PORT) \
			-L 127.0.0.1:$(DB_PORT):$(REMOTE_DB_HOST):$(REMOTE_DB_PORT) \
			$(SSH_USER)@$(SSH_HOST); \
	fi

tunnel-stop:
	ssh -S "$(SSH_SOCKET)" -O exit \
		-p $(SSH_PORT) $(SSH_USER)@$(SSH_HOST)

tunnel-status:
	ssh -S "$(SSH_SOCKET)" -O check \
		-p $(SSH_PORT) $(SSH_USER)@$(SSH_HOST)

test-db: tunnel
	python -m pytest test/test_database.py -v

test: tunnel
	python -m pytest test/ -v
