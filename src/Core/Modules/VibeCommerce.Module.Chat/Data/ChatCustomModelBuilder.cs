using System.Linq;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Chat.Data;

public class ChatCustomModelBuilder : ICustomModelBuilder
{
    /// <summary>Locked by name while a message is added (<c>FOR UPDATE</c>).</summary>
    public const string ConversationsTable = "t_vibecommerce_chat_conversations";

    public void Build(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Conversation>(c =>
        {
            c.ToTable("chat_conversations");
            c.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            c.HasOne(x => x.AssignedAgent).WithMany().HasForeignKey(x => x.AssignedAgentId).OnDelete(DeleteBehavior.Restrict);
            c.HasIndex(x => new { x.CustomerId, x.ClientRequestId }).IsUnique();
            c.HasIndex(x => new { x.Status, x.LastMessageOn, x.Id }).IsDescending(false, true, false);
            c.HasIndex(x => new { x.AssignedAgentId, x.Status, x.LastMessageOn }).IsDescending(false, false, true);
            c.HasIndex(x => new { x.CustomerId, x.LastMessageOn }).IsDescending(false, true);
        });
        modelBuilder.Entity<ConversationParticipant>(p =>
        {
            p.ToTable("chat_participants");
            p.HasOne(x => x.Conversation).WithMany(x => x.Participants).HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            p.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            p.HasIndex(x => new { x.ConversationId, x.UserId }).IsUnique();
        });
        modelBuilder.Entity<ConversationMessage>(m =>
        {
            m.ToTable("chat_messages");
            m.HasOne(x => x.Conversation).WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            m.HasOne(x => x.Sender).WithMany().HasForeignKey(x => x.SenderId).OnDelete(DeleteBehavior.Restrict);
            m.HasIndex(x => new { x.ConversationId, x.Seq }).IsUnique();
            m.HasIndex(x => new { x.ConversationId, x.SenderId, x.ClientMessageId }).IsUnique();
        });
        modelBuilder.Entity<ConversationAssignment>(a =>
        {
            a.ToTable("chat_assignments");
            a.HasOne(x => x.Conversation).WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            a.HasOne(x => x.FromAgent).WithMany().HasForeignKey(x => x.FromAgentId).OnDelete(DeleteBehavior.Restrict);
            a.HasOne(x => x.ToAgent).WithMany().HasForeignKey(x => x.ToAgentId).OnDelete(DeleteBehavior.Restrict);
            a.HasOne(x => x.ChangedBy).WithMany().HasForeignKey(x => x.ChangedById).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<ConversationNote>(n =>
        {
            n.ToTable("chat_internal_notes");
            n.HasOne(x => x.Conversation).WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            n.HasOne(x => x.Author).WithMany().HasForeignKey(x => x.AuthorId).OnDelete(DeleteBehavior.Restrict);
        });
        // Off until the store turns it on ("System > Settings").
        modelBuilder.Entity<AppSetting>().HasData([.. new ChatSettings().ToAppSettings()
            .Select(x => new AppSetting(x.Key) { Module = "Chat", IsVisibleInCommonSettingPage = true, Value = x.Value })]);
    }
}
