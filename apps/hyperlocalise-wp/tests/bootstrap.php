<?php

define('ABSPATH', __DIR__ . '/');
define('MINUTE_IN_SECONDS', 60);

require_once dirname(__DIR__) . '/vendor/autoload.php';
require_once dirname(__DIR__) . '/src/autoload.php';

/**
 * @param mixed $default
 * @return mixed
 */
function get_option(string $name, $default = false)
{
    return $GLOBALS['hyperlocalise_test_options'][$name] ?? $default;
}

function untrailingslashit(string $value): string
{
    return rtrim($value, '/\\');
}
