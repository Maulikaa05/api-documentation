<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BedController;
use App\Http\Controllers\ChargeDetailsController;
use App\Http\Controllers\ComplaintController;
use App\Http\Controllers\DashBoardController;
use App\Http\Controllers\DuePaymentController;
use App\Http\Controllers\ElectricityController;
use App\Http\Controllers\FeatureController;
use App\Http\Controllers\InventoryController;
use App\Http\Controllers\PropertyController;
use App\Http\Controllers\RentalDetailsController;
use App\Http\Controllers\RoomOptionController;
use App\Http\Controllers\RoomTypeController;
use App\Http\Controllers\TenantController;
use App\Http\Controllers\MoveInRequestController;
use App\Http\Controllers\MoveOutRequestController;
use App\Http\Controllers\StaffController;
use App\Http\Controllers\WashingMachineUsageController;
use App\Http\Controllers\TenantDashboardController;
use App\Http\Controllers\TenantPaymentController;
use App\Http\Controllers\RoomController;
use App\Http\Controllers\PaymentCollectionController;
use App\Http\Controllers\StorageController;
use App\Http\Controllers\Api\MeterController;
use App\Http\Controllers\Api\SubmeterController;
use App\Http\Controllers\Api\DailyMeterReadingController;
use App\Http\Controllers\Api\ElectricityBillingController;
use App\Http\Controllers\Api\StaffManagementController;

Route::get('/payments/property/{propertyId}', [TenantPaymentController::class, 'showPaymentsByPropertyId']);



Route::post('/system/migrate', [\App\Http\Controllers\SystemController::class, 'runMigrations']);
Route::post('/system/clear-cache', [\App\Http\Controllers\SystemController::class, 'clearCache']);

Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);
Route::post('/verify-otp', [AuthController::class, 'verifyOtp']);
Route::post('/accept-terms', [AuthController::class, 'acceptTerms'])->middleware('auth:api');
Route::get('/whatsapp/refresh-token', [AuthController::class, 'refreshWhatsappAccessToken']);

Route::prefix('due-payments')->controller(DuePaymentController::class)->group(function () {
    Route::get('/', 'index');
    Route::put('{id}', 'update');
    Route::delete('{id}', 'destroy');
    Route::get('tenant/{tenant_id}', 'getByTenant');
});





Route::get('/storage-link', [StorageController::class, 'createLink']);

Route::middleware('ensure.valid.token')->group(function () {
    // Storage Link Route

    // Payment Collection Routes
    Route::prefix('payment-collection')->controller(PaymentCollectionController::class)->group(function () {
        Route::get('/due-payments/this-month', 'getDuePaymentsThisMonth');
        Route::get('/tenant-payments/this-month', 'getTenantPaymentsThisMonth');
        Route::get('/due-payments/property/{propertyUuid}', 'getDuePaymentsByProperty');
        Route::get('/tenant-payments/property/{propertyUuid}', 'getTenantPaymentsByProperty');
        Route::post('/record-payment', 'recordPayment');
    });
    Route::get('properties/{uuid}', [PropertyController::class, 'show']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/refresh', [AuthController::class, 'refresh']);
    Route::get('/me', [AuthController::class, 'userProfile']);
    Route::get('properties', [PropertyController::class, 'list']);
    Route::get('dashboard', [DashBoardController::class, 'get']);
    Route::get('tenant-dashboard', [TenantDashboardController::class, 'get']);
    Route::get('dashboard/occupancy-trends', [DashBoardController::class, 'getOccupancyTrends']);
    Route::get('dashboard/revenue-analytics', [DashBoardController::class, 'getRevenueAnalytics']);
    Route::get('dashboard/collection-efficiency', [DashBoardController::class, 'getCollectionEfficiency']);
    Route::get('dashboard/complaint-metrics', [DashBoardController::class, 'getComplaintMetrics']);
    Route::get('dashboard/electricity-trends', [DashBoardController::class, 'getElectricityTrends']);
    Route::get('dashboard/tenant-retention', [DashBoardController::class, 'getTenantRetention']);
    Route::get('/properties-inventory', [PropertyController::class, 'listPropertyInventory']);
    Route::post('property/create', [PropertyController::class, 'store']);
    Route::get('property/features', [FeatureController::class, 'list']);
    Route::get('/tenant/{tenant_id}/electricity', [ElectricityController::class, 'getTenantElectricity']);
    Route::middleware('property.access')->group(function () {
        Route::put('properties/{uuid}', [PropertyController::class, 'updateProperty']);
        Route::put('properties/{uuid}/edit', [PropertyController::class, 'safeUpdate']);
        Route::post('properties/{uuid}/room-types', [RoomTypeController::class, 'store']);
        Route::post('property/{uuid}/property-detail/create', [PropertyController::class, 'createPropertyDetails']);
        Route::get('properties/{uuid}/room-types', [RoomTypeController::class, 'list']);
        Route::get('properties/{uuid}/room-types/{roomType:id}', [RoomTypeController::class, 'show']);
        Route::put('properties/{uuid}/room-types/{roomType:uuid}', [RoomTypeController::class, 'update']);
        Route::post('properties/{uuid}/room-types/{roomType:uuid}/delete', [RoomTypeController::class, 'destroy']);
        Route::put('properties/{uuid}/rooms/{room:id}/update-room-type', [InventoryController::class, 'updateRoomType']);
        Route::post('properties/{uuid}/agreement', [RoomOptionController::class, 'storeOrUpdate']);
        Route::get('properties/{uuid}/agreement', [RoomOptionController::class, 'showOption']);
        Route::post('properties/{uuid}/rental-details', [RoomOptionController::class, 'show']);
        Route::post('property/{uuid}/rental', [RentalDetailsController::class, 'storeOrUpdate']);
        Route::get('property/{uuid}/rental', [RentalDetailsController::class, 'show']);
        Route::post('property/{uuid}/charges', [ChargeDetailsController::class, 'store']);
        Route::get('property/{uuid}/charges', [ChargeDetailsController::class, 'index']);
        Route::post('property/{uuid}/inventory', [InventoryController::class, 'store']);
        Route::post('/property/{uuid}/beds/{bed_id}/tenant', [TenantController::class, 'store']);
        Route::get('/property/{uuid}/rooms/{room_id}/beds/{bed_id}', [TenantController::class, 'get']);
        Route::get('/property/{uuid}/beds/inventory', [BedController::class, 'getBedsStatusForProperty']);
        Route::get('/property/{uuid}/beds', [InventoryController::class, 'BedList']);
        Route::get('/property/{uuid}/beds/{bed_id}', [InventoryController::class, 'BedView']);
        Route::get('/property/{uuid}/tenants', [TenantController::class, 'tenantsList']);
        Route::get('/property/{uuid}/tenants/{tenant_id}', [TenantController::class, 'show']);
        Route::post('/property/{uuid}/tenants/add', [TenantController::class, 'add']);
        Route::put('/property/{uuid}/tenants/{tenant_id}/move-in-date', [TenantController::class, 'updateMoveInDate']);
        Route::get('/property/{uuid}/tenants/{tenant_id}/registration-fees', [TenantController::class, 'getRegistrationFees']);
        Route::put('/property/{uuid}/tenants/{tenant_id}/registration-fees', [TenantController::class, 'updateRegistrationFees']);
        Route::get('/property/{uuid}/tenants/{tenant_id}/advance', [TenantController::class, 'getAdvance']);
        Route::put('/property/{uuid}/tenants/{tenant_id}/advance', [TenantController::class, 'updateAdvance']);
        Route::put('/property/{uuid}/tenants/{tenant_id}/edit', [TenantController::class, 'safeUpdate']);
        Route::get('/property/{uuid}/due-payments', [DuePaymentController::class, 'getByProperty']);
        Route::post('/properties/{uuid}/beds/{bed_id}/assign-tenant/{tenant_id}', [TenantController::class, 'assignTenantToBed']);
        Route::get('properties/{uuid}/electricity-billings/monthly-stats', [ElectricityBillingController::class, 'getMonthlyStats']);
        Route::get('properties/{uuid}/electricity-billings/summary', [ElectricityBillingController::class, 'getSummary']);
        Route::post('/property/{uuid}/electricity/{room:id}/create', [ElectricityController::class, 'store']);
        Route::get('/property/{uuid}/electricity/{room:id}/readings', [ElectricityController::class, 'list']);
        Route::get('properties/{uuid}/rooms', [RoomController::class, 'list']);
        Route::get('properties/{uuid}/rooms/{roomUuid}', [RoomController::class, 'show']);
        Route::delete('properties/{uuid}/rooms/{roomId}', [RoomController::class, 'destroy']);
        Route::post('properties/{uuid}/rooms/{roomId}/restore', [RoomController::class, 'restore']);
    });
    Route::put('/beds/{bedId}/status', [InventoryController::class, 'updateBedStatus']);
    Route::post('/beds/{bedId}/remove-tenant', [BedController::class, 'removeTenantFromBed']);
    Route::get('/bed/{bedId}/tenant', [TenantController::class, 'getTenantByBed']);

    Route::prefix('washing-machine-usage')->controller(WashingMachineUsageController::class)->group(function () {
        Route::get('/', 'getByTenant');
        Route::get('/property/{propertyId}', 'listByProperty');
        Route::post('/', 'store');
        Route::get('/{id}', 'show');
        Route::put('/{id}', 'update');
        Route::delete('/{id}', 'destroy');
    });
    Route::get('washing-machine-usage/tenant/{tenant_id}', [WashingMachineUsageController::class, 'getByTenantId']);
    Route::apiResource('complaints', ComplaintController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
    Route::get('/all-complaints', [ComplaintController::class, 'allComplaints']);
    Route::get('/property/tenants', [TenantController::class, 'tenantsListLimited']);
    Route::get('/property/{uuid}/tenants-without-beds', [TenantController::class, 'getTenantsWithoutBeds']);
    Route::get('/my-due-payments', [DuePaymentController::class, 'show']);

    // Routes for MoveInRequest
    Route::prefix('move-in-requests')->controller(MoveInRequestController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/create', 'store');
        Route::put('/{id}', 'update');
        Route::delete('/{id}', 'destroy');
        Route::post('/{id}/cancel', 'cancelMoveIn');
        Route::post('/bed/{bedId}/cancel-all', 'cancelAllMoveInsByBed');
        Route::get('/list', 'list');
        Route::get('/property/{propertyId}', 'listByProperty');
    });

    Route::post('tenant/payment', [TenantPaymentController::class, 'store']);
    Route::get('tenant/payment', [TenantPaymentController::class, 'tenantpayment']);
    Route::get('tenant/{tenantId}/payments', [TenantPaymentController::class, 'getPaymentsByTenantId']);
    Route::put('/payments/{id}/status', [App\Http\Controllers\TenantPaymentController::class, 'updateStatus']);
    Route::post('/verify-payment-token', [TenantPaymentController::class, 'verifyToken']);
    Route::post('/confirm-payment', [TenantPaymentController::class, 'confirmPayment']);
    Route::get('/pending-payments', [TenantPaymentController::class, 'getPendingPayments']);
    Route::get('/pending-verification-stats', [TenantPaymentController::class, 'getPendingVerificationStats']);

    // Routes for MoveOutRequest
    Route::prefix('move-out-requests')->controller(MoveOutRequestController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/create', 'store');
        Route::put('/{id}', 'update');
        Route::delete('/{id}', 'destroy');
        Route::post('/{id}/cancel', 'cancelMoveOut');
        Route::post('/bed/{bedId}/cancel-all', 'cancelAllMoveOutsByBed');
        Route::get('/list', 'list');
        Route::get('/property/{propertyId}', 'listByProperty');
    });
    Route::post('/move-out-request', [App\Http\Controllers\MoveOutRequestController::class, 'store']);

    // Routes for Staff Management
    Route::prefix('staff-management')->controller(StaffManagementController::class)->group(function () {
        Route::get('/', 'index'); // List all staff
        Route::post('/', 'store'); // Create a new staff
        Route::get('/{id}', 'show'); // Show a specific staff
        Route::put('/{id}', 'update'); // Update a specific staff
        Route::delete('/{id}', 'destroy'); // Delete a specific staff
    });

    // Legacy Staff Routes (keeping for backward compatibility)
    Route::prefix('staff')->controller(StaffController::class)->group(function () {
        Route::get('/', 'index'); // List all staff
        Route::post('/create', 'store'); // Create a new staff
        Route::get('/{id}', 'show'); // Show a specific staff
        Route::put('/{id}', 'update'); // Update a specific staff
        Route::delete('/{id}', 'destroy'); // Delete a specific staff
    });

    // Complaint Updates
    Route::get('/complaints/{complaint_id}/updates', [App\Http\Controllers\ComplaintUpdateController::class, 'index']);
    Route::post('/complaint-updates', [App\Http\Controllers\ComplaintUpdateController::class, 'store']);
    Route::get('/complaint-updates/{id}', [App\Http\Controllers\ComplaintUpdateController::class, 'show']);
    Route::put('/complaint-updates/{id}', [App\Http\Controllers\ComplaintUpdateController::class, 'update']);
    Route::delete('/complaint-updates/{id}', [App\Http\Controllers\ComplaintUpdateController::class, 'destroy']);
});

Route::post('/due-payments/generate', [\App\Http\Controllers\DuePaymentController::class, 'generateDue']);
Route::get('/property/{uuid}/due-payments/download', [DuePaymentController::class, 'downloadCsv']);
Route::middleware('auth:api')->get('/tenant/moveout-info', [TenantDashboardController::class, 'getMoveOutInfo']);

// Meter Management Routes
Route::middleware('ensure.valid.token')->group(function () {
    // Main Meter Routes
    Route::prefix('properties/{propertyUuid}/meters')->controller(MeterController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::get('/{meterUuid}', 'show');
        Route::put('/{meterUuid}', 'update');
        Route::delete('/{meterUuid}', 'destroy');
        Route::post('/{meterUuid}/connect-rooms', 'connectRooms');
        Route::get('/{meterUuid}/rooms', 'getConnectedRooms');
    });

    // Submeter Routes
    Route::prefix('properties/{propertyUuid}/submeters')->controller(SubmeterController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::get('/{submeterUuid}', 'show');
        Route::put('/{submeterUuid}', 'update');
        Route::delete('/{submeterUuid}', 'destroy');
        Route::post('/{submeterUuid}/connect-rooms', 'connectRooms');
        Route::get('/{submeterUuid}/rooms', 'getConnectedRooms');
    });

    // Additional Meter Routes
    Route::prefix('meters')->controller(MeterController::class)->group(function () {
        Route::get('/{meterUuid}/rooms', 'getConnectedRooms');
        Route::post('/{meterUuid}/connect-rooms', 'connectRooms');
    });

    Route::prefix('submeters')->controller(SubmeterController::class)->group(function () {
        Route::get('/{submeterUuid}/rooms', 'getConnectedRooms');
        Route::post('/{submeterUuid}/connect-rooms', 'connectRooms');
        Route::get('/parent/{parentMeterUuid}', 'getByParentMeter');
    });

    // Daily Meter Reading Routes
    Route::prefix('properties/{propertyUuid}/daily-readings')->controller(DailyMeterReadingController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('/latest', 'getLatest');
        Route::post('/', 'store');
        Route::post('/batch', 'storeBatch');
        Route::post('/process', 'processReadings');
        Route::get('/summary', 'getSummary');
    });

    // Room Readings Routes
    Route::prefix('properties/{propertyUuid}/room-readings')->controller(DailyMeterReadingController::class)->group(function () {
        Route::get('/', 'getRoomReadings');
    });

    // Individual Meter/Submeter Reading Routes
    Route::prefix('meters/{meterUuid}/readings')->controller(DailyMeterReadingController::class)->group(function () {
        Route::get('/', 'getMeterReadings');
    });

    Route::prefix('submeters/{submeterUuid}/readings')->controller(DailyMeterReadingController::class)->group(function () {
        Route::get('/', 'getSubmeterReadings');
    });

    // Reading Management Routes
    Route::prefix('daily-readings')->controller(DailyMeterReadingController::class)->group(function () {
        Route::get('/report', 'getDetailedReport');
        Route::put('/{readingUuid}', 'update');
        Route::delete('/{readingUuid}', 'destroy');
    });

    // Electricity Billing Routes
    Route::prefix('properties/{propertyUuid}/electricity-billings')->controller(ElectricityBillingController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('/summary', 'getSummary');
    });

    Route::prefix('electricity-billings')->controller(ElectricityBillingController::class)->group(function () {
        Route::get('/{billingUuid}', 'show');
        Route::post('/{billingUuid}/mark-paid', 'markPaid');
        Route::post('/{billingUuid}/mark-unpaid', 'markUnpaid');
    });

    // Tenant and Room specific billing routes
    Route::prefix('tenants/{tenantUuid}/electricity-billings')->controller(ElectricityBillingController::class)->group(function () {
        Route::get('/', 'getTenantBills');
    });

    Route::prefix('rooms/{roomUuid}/electricity-billings')->controller(ElectricityBillingController::class)->group(function () {
        Route::get('/', 'getRoomBills');
    });
});
