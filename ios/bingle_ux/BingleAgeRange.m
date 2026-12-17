#import <React/RCTBridgeModule.h>

// Objective-C bridge that exposes the Swift BingleAgeRange module to React
// Native (#54). See BingleAgeRange.swift for the implementation.
@interface RCT_EXTERN_MODULE (BingleAgeRange, NSObject)

RCT_EXTERN_METHOD(requirements:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(requestAgeRange:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)

@end
