migrate(
  (app) => {
    const settings = app.settings()
    if (!settings.batch) {
      settings.batch = {
        enabled: true,
        maxRequests: 100,
        timeout: 30,
        maxBodySize: 128 * 1024 * 1024,
      }
    } else {
      settings.batch.enabled = true
      if (!settings.batch.maxRequests || settings.batch.maxRequests < 100) {
        settings.batch.maxRequests = 100
      }
      if (!settings.batch.timeout || settings.batch.timeout < 30) {
        settings.batch.timeout = 30
      }
    }
    app.save(settings)
  },
  (app) => {
    // no-op revert
  },
)
