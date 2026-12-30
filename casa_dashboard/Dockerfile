FROM node:22-alpine
ENV TZ=Europe/Brussels HOUSE_DIR=/share/casa-dashboard
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "start.js"]
