#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// ObjC bridge that exposes the Swift BingleProtectedData RCTEventEmitter to
// React Native (issue bingle_ux_rn#142). See BingleProtectedData.swift for the
// implementation.
@interface RCT_EXTERN_MODULE (BingleProtectedData, RCTEventEmitter)

RCT_EXTERN_METHOD(isProtectedDataAvailable:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
