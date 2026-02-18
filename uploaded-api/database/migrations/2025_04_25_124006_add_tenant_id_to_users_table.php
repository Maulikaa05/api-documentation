<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
{
    Schema::table('users', function (Blueprint $table) {
        $table->unsignedBigInteger('tenant_id')->nullable()->after('role');
    });

    // Step 2: Match users with role 'tenant' to tenants by name
    $tenants = DB::table('tenants')->get();

    foreach ($tenants as $tenant) {
        DB::table('users')
            ->where('role', 'tenant')
            ->where('name', $tenant->name)
            ->update(['tenant_id' => $tenant->id]);
    }

    // Step 3: Optional - make column non-nullable after populating

}

    public function down(): void
{
    // Step 1: Remove tenant_id column
    Schema::table('users', function (Blueprint $table) {
        $table->dropColumn('tenant_id');
    });
}
};
