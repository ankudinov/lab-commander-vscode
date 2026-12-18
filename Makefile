.DEFAULT_GOAL := help
.PHONY: help stop

DOCKER ?= docker
DEVCONTAINER_CONFIG := $(CURDIR)/.devcontainer/devcontainer.json

help:
	@printf '%s\n' 'stop  Stop this workspace container'

stop:
	@ids="$$( $(DOCKER) ps -q \
		--filter 'label=devcontainer.local_folder=$(CURDIR)' \
		--filter 'label=devcontainer.config_file=$(DEVCONTAINER_CONFIG)')" || exit $$?; \
	if [ -n "$$ids" ]; then \
		printf '%s\n' "$$ids" | xargs $(DOCKER) stop; \
	else \
		echo 'Lab Commander container is already stopped.'; \
	fi
