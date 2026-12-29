# Explicit isolated rebuild aliases. Invoke `make -f rebuild.mk <target>`.
# Legacy root package scripts/deployment detection remain untouched.
.PHONY: help install dev build typecheck test integration lint secret-scan migrate seed-demo verify-data validate-dataset postman-check sample-setup sample-run
help:
	@printf '%s\n' 'MediSync isolated rebuild: make -f rebuild.mk <target>' 'install dev build typecheck test integration lint secret-scan migrate seed-demo verify-data validate-dataset postman-check sample-setup sample-run' 'DB operations require a reviewed isolated rebuild/.env. Never target a live schema.'
install:
	npm --prefix rebuild ci
dev:
	npm --prefix rebuild run dev
build:
	npm --prefix rebuild run build
typecheck:
	npm --prefix rebuild run typecheck
test:
	npm --prefix rebuild test
integration:
	npm --prefix rebuild run test:integration
lint:
	npm --prefix rebuild run lint:eslint -- --max-warnings=0
secret-scan:
	npm --prefix rebuild run scan:secrets
migrate:
	npm --prefix rebuild run db:migrate
seed-demo:
	npm --prefix rebuild run db:seed:demo
verify-data:
	npm --prefix rebuild run data:verify
validate-dataset:
	cd rebuild && node scripts/validate-demo-dataset.mjs database/examples/fictional-demo-dataset.json
postman-check:
	cd rebuild && node scripts/generate-postman.mjs --check
sample-setup:
	cd rebuild && bash scripts/setup-sample-demo.sh

sample-run:
	cd rebuild && bash scripts/run-sample-demo.sh
