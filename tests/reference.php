<?php
// CLI only. Run Laravel's HTTP kernel with in-memory cache and private counter tables.
if (PHP_SAPI !== 'cli') exit(1);
define('LARAVEL_START', microtime(true));
$root = realpath(__DIR__.'/../../admin.dailyadin.com');
chdir($root);
foreach (['APP_PACKAGES_CACHE'=>'packages.php','APP_SERVICES_CACHE'=>'services.php'] as $key=>$file) {
    putenv($key.'=../dailyadinnode/.local/'.$file);
}
putenv('DB_HOST=127.0.0.1');
putenv('CACHE_STORE=array');
require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
$db = $app->make('db')->connection();
if ($db->getConfig('host') !== '127.0.0.1' || !$app->environment('local')) exit(2);
$isolated = false;
foreach (json_decode(stream_get_contents(STDIN),true) as $path) {
    $post = str_starts_with($path,'POST ');
    if ($post && !$isolated) {
        $id = intval(explode('/',substr($path,5))[1]);
        $row = $db->table('bn_contents')->where('id',$id)->first();
        foreach (['bn_contents','bn_total_hits'] as $table) {
            $ddl=$db->selectOne("SHOW CREATE TABLE $table")->{'Create Table'};
            $db->statement(str_replace('CREATE TABLE','CREATE TEMPORARY TABLE',preg_replace('/,\n +CONSTRAINT .*?(?=,?\n)/','',$ddl)));
        }
        $db->table('bn_contents')->insert((array)$row);
        $isolated = true;
    }
    $uri = $post ? substr($path,5) : $path;
    if (!$isolated && preg_match('~^contents/\d+~',$uri) && !str_contains($uri,'count_view=0')) exit(3);
    $request=Illuminate\Http\Request::create('http://127.0.0.1:4124/api/v1/'.$uri,$post?'POST':'GET',[],[],[],['HTTP_ACCEPT'=>'application/json']);
    $response=$kernel->handle($request);
    echo json_encode([$response->getStatusCode(),json_decode($response->getContent()),$request->route()?->uri()],JSON_UNESCAPED_UNICODE)."\n";
    $kernel->terminate($request,$response);
}
