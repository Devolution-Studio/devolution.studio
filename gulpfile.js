require('dotenv').config();

const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const gulp = require('gulp');
const concat = require('gulp-concat');
const cleanCSS = require('gulp-clean-css');
const rename = require('gulp-rename');
const tap = require('gulp-tap');
const terser = require('gulp-terser');
const MarkdownIt = require('markdown-it');

const markdown = new MarkdownIt({ html: true, linkify: true });

gulp.task('clean', () => fs.rm('./dist', { recursive: true, force: true }));

gulp.task('copy:assets', function () {
    return gulp
        .src('./public/**/*', {
            ignore: [
                './public/**/main.css',
                './public/**/main.js',
                './public/**/*.{svg,png,jpg,gif,ttf,woff,eof,pdf}',
            ],
        })
        .pipe(gulp.dest('./dist/public/'));
});

gulp.task('copy:files', function () {
    return gulp
        .src('./public/**/*.{svg,png,jpg,gif,ttf,woff,woff2,eot,pdf}', {
            encoding: false,
        })
        .pipe(gulp.dest('./dist/public/'));
});

gulp.task('optimize:js', () =>
    gulp
        .src(['./public/js/main.js'])
        .pipe(concat('main.js'))
        .pipe(terser())
        .pipe(gulp.dest('./dist/public/js/'))
);

gulp.task('optimize:css', () =>
    gulp
        .src(['./public/css/vendors.css', './public/css/main.css'])
        .pipe(concat('main.css'))
        .pipe(cleanCSS())
        .pipe(gulp.dest('./dist/public/css/'))
);

gulp.task('copy:server', () => {
    return gulp
        .src('./src/**/*.js')
        .pipe(terser())
        .pipe(
            rename(function (path) {
                path.extname = '.js';
            })
        )
        .pipe(gulp.dest('./dist/server/'));
});

gulp.task('copy:views', () => {
    return gulp.src('./views/**/*.handlebars').pipe(gulp.dest('./dist/views/'));
});

gulp.task('render:md-articles', () =>
    gulp
        .src('./public/articles/*.md')
        .pipe(
            tap((file) => {
                file.contents = Buffer.from(
                    markdown.render(file.contents.toString())
                );
            })
        )
        .pipe(
            rename((path) => {
                path.extname = '.handlebars';
            })
        )
        .pipe(gulp.dest('./dist/views/partials'))
);

gulp.task('copy:config-files', () => {
    return gulp
        .src(['./package*.json'], { allowEmpty: true })
        .pipe(gulp.dest('./dist/'));
});

gulp.task(
    'reload',
    gulp.series(
        'copy:assets',
        'optimize:js',
        'optimize:css',
        'render:md-articles'
    )
);

gulp.task(
    'build',
    gulp.series(
        'clean',
        'copy:assets',
        'copy:files',
        'copy:config-files',
        'optimize:js',
        'optimize:css',
        'copy:server',
        'copy:views',
        'render:md-articles'
    )
);

gulp.task(
    'build-light',
    gulp.series(
        'copy:assets',
        'copy:files',
        'copy:config-files',
        'optimize:js',
        'optimize:css',
        'copy:server',
        'copy:views',
        'render:md-articles'
    )
);

gulp.task(
    'refresh',
    gulp.series(
        'copy:assets',
        'copy:files',
        'copy:config-files',
        'optimize:js',
        'optimize:css',
        'copy:server',
        'copy:views',
        'render:md-articles'
    )
);

gulp.task(
    'watch',
    gulp.series('build-light', function () {
        const watchArgs = ['--watch'];
        if (process.platform !== 'linux') {
            watchArgs.unshift('--watch-path=./dist');
        }
        watchArgs.push('./dist/server/server.js');

        const child = spawn(process.execPath, watchArgs, {
            stdio: 'inherit',
        });
        const watchers = [
            gulp.watch('./public/**/*', gulp.parallel('reload')),
            gulp.watch('./views/**/*', gulp.series('copy:views')),
            gulp.watch('./src/**/*.js', gulp.series('copy:server')),
        ];
        const stop = () => {
            child.kill();
            watchers.forEach((watcher) => watcher.close());
            process.exit(0);
        };
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
        return new Promise((resolve) => child.once('close', resolve));
    })
);
