.DEFAULT_GOAL := help

BE_DIR := mediadock-BE
FE_DIR := mediadock-FE

.PHONY: help deps run dev-be dev-fe build start update-ytdlp test

help:
	@echo make deps          Install backend and frontend npm packages, including yt-dlp, ffmpeg and gallery-dl
	@echo make run           Run backend on 8080 and frontend on 5173 for development
	@echo make dev-be        Run only the Node backend
	@echo make dev-fe        Run only the Vite frontend
	@echo make build         Build the frontend into mediadock-FE/dist
	@echo make start         Build the frontend and serve everything from the backend on 8080
	@echo make test          Run backend tests
	@echo make update-ytdlp  Update yt-dlp and gallery-dl to the latest versions

deps:
	cd $(BE_DIR) && npm install
	-cd $(BE_DIR) && npm run setup:python-tools
	node -e "require('fs').existsSync('$(BE_DIR)/.env') || require('fs').copyFileSync('$(BE_DIR)/.env.example', '$(BE_DIR)/.env')"
	cd $(FE_DIR) && npm install

run:
	$(MAKE) -j2 dev-be dev-fe

dev-be:
	cd $(BE_DIR) && npm run dev

dev-fe:
	cd $(FE_DIR) && npm run dev

build:
	cd $(FE_DIR) && npm run build

start: build
	cd $(BE_DIR) && npm start

update-ytdlp:
	cd $(BE_DIR) && npm rebuild youtube-dl-exec
	cd $(BE_DIR) && npm run setup:python-tools

test:
	cd $(BE_DIR) && npm test
