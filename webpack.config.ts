import webpack from 'webpack';
import type { Configuration as DevServerConfiguration } from 'webpack-dev-server';
import path from 'path';

import HTMLPlugin from 'html-webpack-plugin';
import CSSPlugin from 'mini-css-extract-plugin';

// Node loads this file as an ES module (type stripping), where __dirname does not exist.
const ROOT = import.meta.dirname;

interface Configuration extends webpack.Configuration {
  devServer?: DevServerConfiguration;
}

interface Env {
  /**
   * `--env test` (npm run build:test): build src/testing/index.tsx into dist-test/. It adds the
   * deterministic session states and hooks used by the Playwright tests and the performance script;
   * the production entry (src/index.tsx, into dist/) never imports src/testing/.
   */
  test?: boolean;
}

/**
 * Content-Security-Policy repeated as a meta tag for hosts that do not send the nginx headers
 * (nginx/security-headers.conf is the source of truth). Production-mode builds only: the dev server's
 * error overlay styles itself inline.
 */
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

const configuration = (env: Env = {}, { mode }: { mode?: string } = {}): Configuration => ({
  context: ROOT,
  entry: env.test ? './src/testing/index.tsx' : './src/index.tsx',
  output: {
    path: path.resolve(ROOT, env.test ? 'dist-test' : 'dist'),
    filename: '[name].[contenthash].js',
    clean: true,
  },
  // No source maps in the production build: the image ships no maps and no reference to one.
  devtool: mode === 'production' && !env.test ? false : 'source-map',
  optimization: { splitChunks: { chunks: 'all' } },
  resolve: { extensions: ['.ts', '.tsx', '.js', '.json'] },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        loader: 'ts-loader',
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: [
          CSSPlugin.loader,
          {
            loader: 'css-loader',
            options: { sourceMap: mode !== 'production' || !!env.test },
          },
        ],
      },
      {
        test: /\.(png|jpg|gif|svg)$/,
        type: 'asset/resource',
      },
    ],
  },
  devServer: {
    compress: true,
    port: 8080,
    hot: true,
    open: true,
    server: 'https',
    historyApiFallback: true,
  },
  plugins: [
    new HTMLPlugin({
      title: 'Atorch Console',
      template: path.resolve(ROOT, './src/index.html'),
      favicon: path.resolve(ROOT, './assets/ammeter.png'),
      meta: {
        ...(mode === 'production' ? { 'Content-Security-Policy': { 'http-equiv': 'Content-Security-Policy', 'content': CSP } } : {}),
        referrer: 'no-referrer',
      },
    }),
    new CSSPlugin({ filename: '[name].[contenthash].css' }),
    new webpack.ProvidePlugin({
      Buffer: ['buffer', 'Buffer'],
    }),
  ],
  stats: 'minimal',
});

export default configuration;
