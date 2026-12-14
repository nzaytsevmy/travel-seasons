import sharpService from 'astro/assets/services/sharp';

// The rendered frame crops each responsive photo once, with its own aspect
// ratio and focal point. Keep the entire photograph in width-based variants.
// An explicit fit (e.g. cover for a fixed preview) is always intentional.
export default {
  ...sharpService,
  transform(input, options, config, logger) {
    if (options.width && options.height && !options.fit) {
      const { height, ...byWidth } = options;
      return sharpService.transform(input, byWidth, config, logger);
    }
    return sharpService.transform(input, options, config, logger);
  },
};
