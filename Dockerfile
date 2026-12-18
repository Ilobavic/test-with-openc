FROM node:22-alpine

WORKDIR /app

# Install dependencies (dev deps are needed to build the frontend + run prisma CLI)
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npx prisma generate && npm run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

# Apply the schema (creates the SQLite file on first boot) then start the API + web app
CMD ["sh", "-c", "npx prisma db push --skip-generate && node server/index.js"]
