using System;

namespace VibeCommerce.Infrastructure.Security;

/// <summary>The controller writes its own audit log entries (sign-in, passwords, live chat): the audit log filter skips it.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class SkipAuditLogAttribute : Attribute;
