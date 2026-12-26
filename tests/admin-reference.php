<?php
// Only the local comparison runner may use this router.
if (PHP_SAPI !== 'cli-server' || !getenv('PARITY_USER') || $_SERVER['REMOTE_ADDR'] !== '127.0.0.1') exit;
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
if ($path !== '/' && is_file(getcwd().$path)) return false;
if (!preg_match('~^/(admin|dashboard)(/|$)~',$path)) {http_response_code(404);exit;}
if ($_SERVER['REQUEST_METHOD'] !== 'GET' && $path !== '/admin/login') {http_response_code(403);exit;}
define('LARAVEL_START', microtime(true));
require '../vendor/autoload.php';
$app = require '../bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$request = Illuminate\Http\Request::capture();
$app->instance('request',$request);
$kernel->bootstrap();
$db=$app->make('db')->connection();
if (!$app->environment('local') || $db->getConfig('host') !== '127.0.0.1') exit;
$db->statement('CREATE TEMPORARY TABLE users AS SELECT * FROM users');
$db->table('users')->insert(json_decode(getenv('PARITY_USER'),true));
if($path === '/dashboard/bn-scroll/9000002/edit'){
    $db->statement('CREATE TEMPORARY TABLE bn_scrolls AS SELECT * FROM bn_scrolls WHERE 0');
    $db->table('bn_scrolls')->insert(json_decode(getenv('PARITY_SCROLL'),true));
}
if(preg_match('~^/dashboard/bn-content/([0-9]+)/edit$~',$path,$m)){
    $db->statement('CREATE TEMPORARY TABLE bn_contents AS SELECT * FROM bn_contents WHERE id='.(int)$m[1]);
}
$response=$kernel->handle($request);
$response->send();
$kernel->terminate($request,$response);
