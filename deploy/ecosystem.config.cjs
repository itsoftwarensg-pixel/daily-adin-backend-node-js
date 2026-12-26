module.exports = {
  apps: [
    {
      name: "dailyadin-admin",
      cwd: require("node:path").resolve(__dirname, ".."),
      script: "dist/server.js",
      instances: 1,
      exec_mode: "fork",
      env: { NODE_ENV: "production" },
      restart_delay: 3000,
      time: true,
    },
  ],
};
